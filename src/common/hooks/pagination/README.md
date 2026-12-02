# useResponsivePagination

Hook genérico para coordinar paginado desktop y scroll infinito mobile. Comparte
el breakpoint de `PaginatedSelector` y no depende de APIs ni de tipos de un módulo.

## Uso

La integración usa dos pasos para mantener las llamadas a RTK Query directas e
incondicionales. `getPagination` es una función común, no otro hook.

```tsx
const pagination = useResponsivePagination<AnimalPostResponse>({
  queryKey: JSON.stringify(queryArgs),
});

const desktopQuery = useGetAnimalPostsQuery(
  { ...queryArgs, page: pagination.pageIndex },
  pagination.desktopQueryOptions,
);
const mobileQuery = useGetAnimalPostsForScrollInfiniteQuery(
  queryArgs,
  pagination.mobileQueryOptions,
);

const { items, totalElements, isLoading, isError, desktopProps, mobileProps } =
  pagination.getPagination({ desktop: desktopQuery, mobile: mobileQuery });
```

El consumidor mantiene sus filtros, `Layout` y listado.
Las opciones de consulta incluyen `skip` resuelto por el hook. La pantalla llama
ambas consultas sin conocer el ancho ni decidir cuál activar. El selector elige
el control visual y el hook coordina la consulta y los resultados de esa variante.
Pasa `pagination.resolution`, `desktopProps` y `mobileProps` al selector existente.
El hook prepara `mobileProps.loadMoreError` con el callback de reintento cuando
falla una carga y hay elementos visibles. `MobilePaginated` muestra el mensaje y
el botón, lo deshabilita durante la carga y pausa el observer mientras haya error.
Los errores sin elementos cargados se exponen mediante `isError` para `Layout`.

`queryKey` identifica categoría, filtros aplicados y demás argumentos del listado;
no debe incluir la página desktop ni los filtros todavía en edición. Al cambiar,
el hook reinicia la UI a la página 1 antes de configurar las nuevas consultas.

`pageIndex` empieza en 0 por defecto. Para un endpoint que numera desde 1, pasar
`firstPageIndex: 1`. Los límites desktop se obtienen de `currentData.totalPages`.

## Contrato de resultados

`PaginationQueries<T>` acepta directamente consultas RTK Query con:

- Desktop: `currentData`, `isFetching`, `isError` y `refetch`.
- Mobile: esos mismos estados, `currentData.pages`, `hasNextPage`, `fetchNextPage`
  y `direction` (opcional, para distinguir el reintento de una página adicional).

Cada página debe cumplir `PaginationPage<T>`: `content: T[]`, `totalElements` y
`totalPages`. Las respuestas `Page<T>` existentes cumplen ese contrato. El hook
usa exclusivamente `currentData`, para evitar mostrar datos de filtros anteriores.
La acumulación, la numeración y el fin de las páginas mobile siguen a cargo del
endpoint infinito de RTK Query.

Si otro endpoint tiene campos diferentes, normalizarlos cerca de su consulta con
una función tipada, sin crear un hook adicional. Por ejemplo, para una respuesta
hipotética `SearchPage<T>`:

```tsx
type SearchPage<T> = { results: T[]; count: number; pageCount: number };

function normalizePage<T>(response: SearchPage<T>): PaginationPage<T> {
  return {
    content: response.results,
    totalElements: response.count,
    totalPages: response.pageCount,
  };
}

const result = pagination.getPagination({
  desktop: {
    ...desktopQuery,
    currentData: desktopQuery.currentData
      ? normalizePage(desktopQuery.currentData)
      : undefined,
  },
  mobile: {
    ...mobileQuery,
    currentData: mobileQuery.currentData
      ? { pages: mobileQuery.currentData.pages.map(normalizePage) }
      : undefined,
  },
});
```

## Verificación

```powershell
node --test tests/mobileInfiniteScroll.test.mjs
npm.cmd run build
npm.cmd run lint
```
