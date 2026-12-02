import { useState } from "react";
import type {
  DesktopPaginatedSelectorProps,
  MobilePaginatedProps,
} from "@/common/components/paginated/PaginatedSelector";
import { PAGINATION_DESKTOP_MIN_WIDTH } from "@/common/components/paginated/pagination.constants";
import { useWindowSize } from "../pageSize/useGetPageSize";

export interface PaginationPage<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
}

interface QueryResult<TData> {
  currentData?: TData;
  isFetching: boolean;
  isError: boolean;
  refetch: () => unknown;
}

export interface PaginationQueries<T> {
  desktop: QueryResult<PaginationPage<T>>;
  mobile: QueryResult<{ pages: readonly PaginationPage<T>[] }> & {
    hasNextPage: boolean;
    direction?: "forward" | "backward";
    fetchNextPage: () => unknown;
  };
}

export interface ResponsivePaginationResult<T> {
  items: T[];
  totalElements: number;
  isLoading: boolean;
  isError: boolean;
  desktopProps: DesktopPaginatedSelectorProps;
  mobileProps: MobilePaginatedProps;
}

interface ResponsivePaginationOptions {
  queryKey: string;
  firstPageIndex?: number;
}

export function useResponsivePagination<T>({
  queryKey,
  firstPageIndex = 0,
}: ResponsivePaginationOptions) {
  const { width: resolution } = useWindowSize();
  const isMobile = resolution < PAGINATION_DESKTOP_MIN_WIDTH;
  const [pagination, setPagination] = useState({ queryKey, currentPage: 1 });

  const currentPage = pagination.queryKey === queryKey ? pagination.currentPage : 1;
  if (pagination.queryKey !== queryKey) {
    setPagination({ queryKey, currentPage: 1 });
  }

  const getPagination = ({
    desktop,
    mobile,
  }: PaginationQueries<T>): ResponsivePaginationResult<T> => {
    const mobilePages = mobile.currentData?.pages;
    const activeQuery = isMobile ? mobile : desktop;
    const activePage = isMobile ? mobilePages?.[0] : desktop.currentData;
    const totalPages = desktop.currentData?.totalPages ?? 0;
    const hasMobileItems = mobilePages?.some((page) => page.content.length > 0) ?? false;

    const onLoadMore = () => {
      if (
        !isMobile ||
        !mobilePages?.length ||
        !mobile.hasNextPage ||
        mobile.isFetching ||
        mobile.isError
      ) {
        return;
      }
      void mobile.fetchNextPage();
    };

    const onRetry = () => {
      if (!isMobile || !hasMobileItems || !mobile.isError || mobile.isFetching) return;
      if (mobile.direction === "forward") {
        void mobile.fetchNextPage();
      } else {
        void mobile.refetch();
      }
    };

    return {
      items: isMobile
        ? mobilePages?.flatMap((page) => page.content) ?? []
        : desktop.currentData?.content ?? [],
      totalElements: activePage?.totalElements ?? 0,
      isLoading: activeQuery.currentData === undefined && activeQuery.isFetching,
      isError: activeQuery.isError && (!isMobile || !hasMobileItems),
      desktopProps: {
        currentPage,
        totalPages,
        onPageChange: (page) => {
          if (isMobile || desktop.isFetching || !Number.isInteger(page)) return;
          setPagination({
            queryKey,
            currentPage: Math.max(1, Math.min(page, Math.max(1, totalPages))),
          });
        },
      },
      mobileProps: {
        hasNextPage: mobile.hasNextPage && !mobile.isError,
        isLoadingMore: mobile.isFetching,
        onLoadMore,
        loadMoreError: isMobile && hasMobileItems && mobile.isError ? { onRetry } : undefined,
      },
    };
  };

  return {
    currentPage,
    pageIndex: currentPage - 1 + firstPageIndex,
    resolution,
    desktopQueryOptions: { skip: isMobile },
    mobileQueryOptions: { skip: !isMobile },
    getPagination,
  };
}
