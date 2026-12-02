import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { configureStore } from '@reduxjs/toolkit'
import { createApi } from '@reduxjs/toolkit/query/react'
import ts from 'typescript'

const require = createRequire(import.meta.url)

// Load the actual TypeScript modules without adding a test bundler or DOM dependency.
function loadSource(path, imports) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2023,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: false,
    },
  })
  const exports = {}
  new Function('require', 'exports', outputText)(
    (id) => Object.hasOwn(imports, id) ? imports[id] : require(id),
    exports,
  )
  return exports
}

function loadPaginationHook(react, getWidth) {
  return loadSource('../src/common/hooks/pagination/useResponsivePagination.ts', {
    react,
    '@/common/components/paginated/pagination.constants': loadSource(
      '../src/common/components/paginated/pagination.constants.ts', {},
    ),
    '../pageSize/useGetPageSize': { useWindowSize: () => ({ width: getWidth(), height: 844 }) },
  })
}

function setupApi(t, respond) {
  const requests = []
  const baseAuthenticatedApi = createApi({
    baseQuery: async (request) => {
      requests.push(request)
      return respond(request)
    },
    endpoints: () => ({}),
    tagTypes: ['AnimalPosts'],
  })
  const { animalPostsApi: api } = loadSource('../src/animals/app/api/animalPostsApi.ts', {
    '@common/app/services/base/baseAuthenticatedApi': { baseAuthenticatedApi },
  })
  const store = configureStore({
    reducer: { [api.reducerPath]: api.reducer },
    middleware: (getDefault) => getDefault().concat(api.middleware),
  })
  t.after(() => store.dispatch(api.util.resetApiState()))
  const endpoint = api.endpoints.getAnimalPostsForScroll
  return {
    requests,
    fetch: (args = {}, direction) => store.dispatch(endpoint.initiate(args, { direction })),
    state: (args = {}) => endpoint.select(args)(store.getState()),
    desktop: (args) => store.dispatch(api.endpoints.getAnimalPosts.initiate(args)),
  }
}

const page = (number, totalPages = 2) => ({
  content: [{ id: `post-${number}` }],
  number,
  totalPages,
  totalElements: totalPages,
  last: number >= totalPages - 1,
})

test('starts at page zero, appends pages and stops at the backend last page', async (t) => {
  const api = setupApi(t, ({ params }) => ({ data: page(params.page) }))
  await api.fetch()
  await api.fetch({}, 'forward')
  assert.deepEqual(api.state().data.pages.flatMap((item) => item.content), [
    { id: 'post-0' }, { id: 'post-1' },
  ])
  assert.equal(api.state().hasNextPage, false)
  await api.fetch({}, 'forward')
  assert.deepEqual(api.requests.map(({ params }) => params.page), [0, 1])
})

test('uses both last and totalPages to determine when to stop, including empty results', async (t) => {
  for (const data of [
    { ...page(0, 5), last: true },
    { ...page(0, 1), last: false },
    { ...page(0, 0), content: [], totalElements: 0 },
  ]) {
    const api = setupApi(t, () => ({ data }))
    await api.fetch()
    assert.equal(api.state().hasNextPage, false)
    await api.fetch({}, 'forward')
    assert.equal(api.requests.length, 1)
  }
})

test('keeps loaded results after failure and retries the same page only when requested', async (t) => {
  let fail = true
  const api = setupApi(t, ({ params }) =>
    params.page === 1 && fail
      ? { error: { status: 500, data: 'failed' } }
      : { data: page(params.page) },
  )
  await api.fetch()
  await api.fetch({}, 'forward')
  assert.equal(api.state().isFetchNextPageError, true)
  assert.deepEqual(api.state().data.pages.map(({ number }) => number), [0])
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(api.requests.length, 2)
  fail = false
  await api.fetch({}, 'forward')
  assert.deepEqual(api.requests.map(({ params }) => params.page), [0, 1, 1])
  assert.deepEqual(api.state().data.pageParams, [0, 1])
  assert.equal(api.state().isError, false)
})

test('does not fetch a second next page while another request is pending', async (t) => {
  let finish
  const api = setupApi(t, ({ params }) => params.page === 0
    ? { data: page(0) }
    : new Promise((resolve) => { finish = resolve }),
  )
  await api.fetch()
  const first = api.fetch({}, 'forward')
  const duplicate = api.fetch({}, 'forward')
  assert.deepEqual(api.requests.map(({ params }) => params.page), [0, 1])
  finish({ data: page(1) })
  await Promise.all([first, duplicate])
  assert.deepEqual(api.state().data.pageParams, [0, 1])
})

test('keeps filters in separate caches and preserves the ordinary desktop query', async (t) => {
  const api = setupApi(t, ({ params }) => ({ data: page(params.page) }))
  const filters = { type: 'ADOPTION', animalSize: 'SMALL', size: 10 }
  await api.fetch(filters)
  await api.fetch(filters, 'forward')
  await api.fetch({ ...filters, type: 'LOST' })
  assert.deepEqual(api.requests[0], { url: '/animal-posts', params: { ...filters, page: 0 } })
  assert.deepEqual(api.state(filters).data.pageParams, [0, 1])
  assert.deepEqual(api.state({ ...filters, type: 'LOST' }).data.pageParams, [0])
  const desktop = await api.desktop({ ...filters, page: 3 })
  assert.equal(desktop.data.number, 3)
  assert.equal(desktop.data.pages, undefined)
  assert.deepEqual(api.state(filters).data.pageParams, [0, 1])
})

function setupObserver(t, overflowY = 'visible') {
  const body = { parentElement: null }
  const root = { parentElement: body, overflowY }
  const sentinel = { parentElement: { parentElement: root, overflowY: 'visible' } }
  const observers = []
  const globals = {
    document: { body, documentElement: {} },
    window: { getComputedStyle: (element) => ({ overflowY: element.overflowY }) },
    IntersectionObserver: class {
      constructor(callback, options) {
        this.emit = (isIntersecting) => callback([{ isIntersecting }])
        this.options = options
        this.disconnected = false
        observers.push(this)
      }
      observe(element) { assert.equal(element, sentinel) }
      disconnect() { this.disconnected = true }
    },
  }
  for (const [key, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous)
      else delete globalThis[key]
    })
  }
  let effect
  let rendered
  const { default: MobilePaginated } = loadSource('../src/common/components/paginated/MobilePaginated.tsx', {
    react: {
      useRef: () => ({ current: sentinel }),
      useEffect: (callback) => { effect = callback },
    },
    '../pawLoader/PawLoader': { default: 'PawLoader' },
    './MobilePaginated.styles': {
      EndOfList: 'div', LoadingContainer: 'div', ErrorContainer: 'section', RetryButton: 'button',
    },
  })
  return {
    observers,
    root,
    get rendered() { return rendered },
    render: (props) => {
      rendered = MobilePaginated(props)
      return effect()
    },
  }
}

test('observes the nearest scroll container and fires once per observer', (t) => {
  const app = setupObserver(t, 'auto')
  let calls = 0
  const cleanup = app.render({ hasNextPage: true, isLoadingMore: false, onLoadMore: () => calls++ })
  const observer = app.observers[0]
  assert.equal(observer.options.root, app.root)
  assert.equal(observer.options.rootMargin, '0px 0px 200px 0px')
  observer.emit(false)
  assert.equal(calls, 0)
  observer.emit(true)
  observer.emit(true)
  assert.equal(calls, 1)
  assert.equal(observer.disconnected, true)
  cleanup()
})

test('uses the viewport without a scroll container and ignores callbacks after cleanup', (t) => {
  const app = setupObserver(t)
  let calls = 0
  const cleanup = app.render({ hasNextPage: true, isLoadingMore: false, onLoadMore: () => calls++ })
  assert.equal(app.observers[0].options.root, null)
  cleanup()
  app.observers[0].emit(true)
  assert.equal(calls, 0)
  assert.equal(app.observers[0].disconnected, true)
})

test('does not observe while loading or after reaching the final page', (t) => {
  const app = setupObserver(t)
  const onLoadMore = () => assert.fail('must not request more data')
  app.render({ hasNextPage: true, isLoadingMore: true, onLoadMore })
  app.render({ hasNextPage: false, isLoadingMore: false, onLoadMore })
  assert.equal(app.observers.length, 0)
})

test('mobile renders the retry UI and pauses observation until the error is cleared', (t) => {
  const app = setupObserver(t)
  let retries = 0
  let loads = 0
  const props = {
    hasNextPage: true,
    isLoadingMore: false,
    onLoadMore: () => loads++,
    loadMoreError: { onRetry: () => retries++ },
  }
  app.render(props)
  assert.equal(app.observers.length, 0)
  const alert = app.rendered.props.children.find((child) => child?.props?.role === 'alert')
  assert.equal(alert.props.children[0].props.children, 'No se pudieron cargar más publicaciones.')
  const button = alert.props.children[1]
  assert.equal(button.props.children, 'Reintentar')
  assert.equal(button.props.disabled, false)
  button.props.onClick()
  assert.equal(retries, 1)
  assert.equal(loads, 0)
  app.render({ ...props, isLoadingMore: true })
  const pendingAlert = app.rendered.props.children.find((child) => child?.props?.role === 'alert')
  assert.equal(pendingAlert.props.children[1].props.disabled, true)
  assert.equal(app.observers.length, 0)
  const cleanup = app.render({ ...props, loadMoreError: undefined })
  assert.equal(app.observers.length, 1)
  assert.equal(app.rendered.props.children.some((child) => child?.props?.role === 'alert'), false)
  app.observers[0].emit(true)
  assert.equal(loads, 1)
  cleanup()
})

test('the mobile screen preserves cards and pauses automatic loading after a failed next page', async (t) => {
  let fail = true
  const api = setupApi(t, ({ params }) => params.page === 1 && fail
    ? { error: { status: 500 } }
    : { data: page(params.page) },
  )
  await api.fetch()
  await api.fetch({}, 'forward')
  const mobileQuery = {
    ...api.state(),
    currentData: api.state().data,
    isFetching: false,
    fetchNextPage: () => api.fetch({}, 'forward'),
  }
  const react = { useState: (value) => [value, () => {}] }
  const { default: AllAnimalsPage } = loadSource('../src/animals/pages/all_animal_posts/AllAnimalsPosts.tsx', {
    react,
    '@/common/hooks/pagination/useResponsivePagination': loadPaginationHook(react, () => 390),
    '@components/index.ts': { CategorySelector: 'CategorySelector' },
    '@icons/index.ts': { FilterIcon: 'FilterIcon' },
    './allAnimalPosts.styles': new Proxy({}, { get: (_, key) => key }),
    '@animals/app/types/AnimalPost.types': { animalPostFilters: [] },
    '@animals/app/api/animalPostsApi': {
      useGetAnimalPostsQuery: (_, options) => {
        assert.equal(options.skip, true)
        return {}
      },
      useGetAnimalPostsForScrollInfiniteQuery: (_, options) => {
        assert.equal(options.skip, false)
        return mobileQuery
      },
    },
    '@/animals/utils/AnimalFormUtils': { animalPostTypeToFilter: () => '', ANIMAL_POST_FILTER_LABELS: {} },
    '@/animals/components/animal_filters/AnimalFilters': { default: 'AnimalFilters' },
    '@/common/components/layout/Layout': { default: 'Layout' },
    '@/animals/components/animal_post_list/AnimalPostList': { default: 'AnimalPostList' },
    '@/common/components/paginated/PaginatedSelector': { default: 'PaginatedSelector' },
  })
  const screen = AllAnimalsPage()
  assert.equal(screen.props.isError, false)
  assert.equal(screen.props.isLoading, false)
  const list = screen.props.children.find((child) => child?.type === 'AnimalPostList')
  assert.deepEqual(list.props.posts, [{ id: 'post-0' }])
  const selector = screen.props.children.find((child) => child?.type === 'PaginatedSelector')
  assert.equal(selector.props.resolution, 390)
  assert.equal(selector.props.mobileProps.hasNextPage, false)
  selector.props.mobileProps.onLoadMore()
  assert.equal(api.requests.length, 2)
  assert.equal(screen.props.children.some((child) => child?.props?.role === 'alert'), false)
  const app = setupObserver(t)
  app.render(selector.props.mobileProps)
  assert.equal(app.observers.length, 0)
  const alert = app.rendered.props.children.find((child) => child?.props?.role === 'alert')
  fail = false
  alert.props.children[1].props.onClick()
  // Await the manual request already started by the retry action.
  await api.fetch({}, 'forward')
  assert.deepEqual(api.requests.map(({ params }) => params.page), [0, 1, 1])
  assert.deepEqual(api.state().data.pageParams, [0, 1])
})

function paginationHarness(width = 1024) {
  let state
  const { useResponsivePagination } = loadPaginationHook({
    useState: (initial) => {
      state ??= initial
      return [state, (next) => { state = next }]
    },
  }, () => width)
  return {
    render: (queryKey = 'all', options = {}) => useResponsivePagination({ queryKey, ...options }),
    resize: (nextWidth) => { width = nextWidth },
  }
}

function queryResults(desktopPage, mobilePages = []) {
  const common = { isFetching: false, isError: false, refetch: () => {} }
  return {
    desktop: { ...common, currentData: desktopPage },
    mobile: {
      ...common,
      currentData: { pages: mobilePages },
      hasNextPage: true,
      fetchNextPage: () => assert.fail('unexpected next page'),
    },
  }
}

test('responsive pagination replaces desktop items and uses backend totals and UI page limits', () => {
  const hook = paginationHarness()
  const queries = queryResults(page(0, 4), [page(0), page(1)])
  let controller = hook.render()
  let result = controller.getPagination(queries)
  assert.equal(controller.pageIndex, 0)
  assert.equal(result.desktopProps.totalPages, 4)
  assert.equal(result.totalElements, 4)
  assert.deepEqual(result.items, [{ id: 'post-0' }])
  result.mobileProps.onLoadMore()
  result.desktopProps.onPageChange(3)
  controller = hook.render()
  queries.desktop.currentData = page(2, 4)
  result = controller.getPagination(queries)
  assert.equal(controller.currentPage, 3)
  assert.equal(controller.pageIndex, 2)
  assert.deepEqual(result.items, [{ id: 'post-2' }])
  result.desktopProps.onPageChange(99)
  assert.equal(hook.render().currentPage, 4)
  result.desktopProps.onPageChange(0)
  assert.equal(hook.render().currentPage, 1)
})

test('resets desktop before issuing queries for a different category or applied filters', () => {
  const hook = paginationHarness()
  const queries = queryResults(page(0, 5))
  hook.render('category-a').getPagination(queries).desktopProps.onPageChange(4)
  assert.equal(hook.render('category-a').pageIndex, 3)
  const changedCategory = hook.render('category-b')
  assert.equal(changedCategory.pageIndex, 0)
  assert.equal(changedCategory.currentPage, 1)
  changedCategory.getPagination(queries).desktopProps.onPageChange(3)
  assert.equal(hook.render('category-b').currentPage, 3)
  assert.equal(hook.render('category-b-small-animals').pageIndex, 0)
  // Returning to an earlier key must also start at the first UI page.
  assert.equal(hook.render('category-a').currentPage, 1)
})

test('switches variants at the shared selector breakpoint and exposes a single active list', () => {
  const { PAGINATION_DESKTOP_MIN_WIDTH: breakpoint } = loadSource(
    '../src/common/components/paginated/pagination.constants.ts', {},
  )
  const hook = paginationHarness(breakpoint - 1)
  const queries = queryResults(page(4, 6), [page(0), page(1)])
  let controller = hook.render()
  assert.equal(controller.desktopQueryOptions.skip, true)
  assert.equal(controller.mobileQueryOptions.skip, false)
  assert.equal('isMobile' in controller, false)
  assert.equal(controller.resolution, breakpoint - 1)
  assert.deepEqual(controller.getPagination(queries).items, [{ id: 'post-0' }, { id: 'post-1' }])
  hook.resize(breakpoint)
  controller = hook.render()
  assert.equal(controller.desktopQueryOptions.skip, false)
  assert.equal(controller.mobileQueryOptions.skip, true)
  assert.deepEqual(controller.getPagination(queries).items, [{ id: 'post-4' }])
})

test('ignores stale RTK data when filters or desktop pages change', () => {
  const hook = paginationHarness()
  const queries = queryResults(undefined)
  queries.desktop.data = page(3)
  queries.desktop.isFetching = true
  queries.mobile.currentData = undefined
  queries.mobile.data = { pages: [page(0), page(1)] }
  queries.mobile.isFetching = true
  for (const width of [1024, 390]) {
    hook.resize(width)
    const result = hook.render('new-filters').getPagination(queries)
    assert.deepEqual(result.items, [])
    assert.equal(result.totalElements, 0)
    assert.equal(result.isLoading, true)
    assert.equal(result.isError, false)
    assert.equal(result.mobileProps.loadMoreError, undefined)
  }
})

test('mobile guards pending and final requests and exposes explicit retry after next-page errors', () => {
  const hook = paginationHarness(390)
  const queries = queryResults(page(0), [page(0)])
  let nextCalls = 0
  let refetchCalls = 0
  queries.mobile.fetchNextPage = () => nextCalls++
  queries.mobile.refetch = () => refetchCalls++
  const resolve = () => hook.render().getPagination(queries)
  resolve().mobileProps.onLoadMore()
  assert.equal(nextCalls, 1)
  queries.mobile.isFetching = true
  resolve().mobileProps.onLoadMore()
  assert.equal(resolve().mobileProps.isLoadingMore, true)
  assert.equal(nextCalls, 1)
  queries.mobile.isFetching = false
  queries.mobile.hasNextPage = false
  resolve().mobileProps.onLoadMore()
  assert.equal(nextCalls, 1)
  queries.mobile.hasNextPage = true
  queries.mobile.isError = true
  queries.mobile.direction = 'forward'
  const failed = resolve()
  assert.equal(failed.isError, false)
  assert.deepEqual(failed.items, [{ id: 'post-0' }])
  assert.equal(failed.mobileProps.hasNextPage, false)
  assert.equal(typeof failed.mobileProps.loadMoreError.onRetry, 'function')
  failed.mobileProps.onLoadMore()
  assert.equal(nextCalls, 1)
  failed.mobileProps.loadMoreError.onRetry()
  assert.equal(nextCalls, 2)
  assert.equal(refetchCalls, 0)
  queries.mobile.direction = undefined
  resolve().mobileProps.loadMoreError.onRetry()
  assert.equal(refetchCalls, 1)
  queries.mobile.isFetching = true
  resolve().mobileProps.loadMoreError.onRetry()
  assert.equal(resolve().mobileProps.isLoadingMore, true)
  assert.equal(refetchCalls, 1)
})

test('initial errors reach Layout and page indexing supports one-based endpoints', () => {
  const hook = paginationHarness(390)
  const queries = queryResults(undefined)
  queries.mobile.currentData = undefined
  queries.mobile.isError = true
  let result = hook.render().getPagination(queries)
  assert.equal(result.isError, true)
  assert.equal(result.isLoading, false)
  assert.equal(result.mobileProps.loadMoreError, undefined)
  // An empty cached page also has no publications to preserve on failure.
  queries.mobile.currentData = { pages: [{ ...page(0), content: [] }] }
  result = hook.render().getPagination(queries)
  assert.equal(result.isError, true)
  assert.equal(result.mobileProps.loadMoreError, undefined)
  hook.resize(1024)
  queries.desktop.isError = true
  result = hook.render().getPagination(queries)
  assert.equal(result.isError, true)
  assert.equal(hook.render('one-based', { firstPageIndex: 1 }).pageIndex, 1)
})

function renderDesktop(currentPage, totalPages, onPageChange = () => {}) {
  const { default: DesktopPaginated } = loadSource('../src/common/components/paginated/DesktopPaginated.tsx', {
    '@/common/icons': { ChevronRight: 'svg', PawPrint: 'svg' },
    './DesktopPaginatedStyles': new Proxy({}, { get: (_, key) => key }),
  })
  return DesktopPaginated({ currentPage, totalPages, onPageChange })
}

test('desktop pagination keeps five decorative paws regardless of total pages', () => {
  for (const [current, total] of [[1, 1], [1, 7], [4, 7], [20, 40], [40, 40], [400, 400]]) {
    const view = renderDesktop(current, total)
    const trail = view.props.children[0].props.children[1]
    assert.equal(trail.props['aria-hidden'], 'true')
    assert.equal(trail.props.children.length, 5)
    assert.equal(trail.props.children.every((paw) => paw.props.onClick === undefined), true)
    assert.equal(view.props.children[1].props.children.join(''), `Página ${current}/${total}`)
  }
})

test('desktop pagination navigates one page at a time and disables boundary navigation', () => {
  const calls = []
  const view = renderDesktop(2, 4, (page) => calls.push(page))
  const [previous, , next] = view.props.children[0].props.children
  previous.props.onClick()
  next.props.onClick()
  assert.deepEqual(calls, [1, 3])
  assert.equal(renderDesktop(1, 4).props.children[0].props.children[0].props.disabled, true)
  assert.equal(renderDesktop(4, 4).props.children[0].props.children[2].props.disabled, true)
  const single = renderDesktop(1, 1).props.children[0].props.children
  assert.equal(single[0].props.disabled, true)
  assert.equal(single[2].props.disabled, true)
  assert.equal(renderDesktop(1, 0), null)
})
