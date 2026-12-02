import DesktopPaginated from "./DesktopPaginated";
import MobilePaginated from "./MobilePaginated";
import { PAGINATION_DESKTOP_MIN_WIDTH } from "./pagination.constants";

export interface DesktopPaginatedSelectorProps {
    currentPage: number;
    totalPages: number;
    onPageChange: (page: number) => void;
}

export interface MobilePaginatedProps {
    hasNextPage: boolean;
    isLoadingMore: boolean;
    onLoadMore: () => void;
    loadMoreError?: { onRetry: () => void };
}

interface PaginatedSelectorProps {
    resolution: number,
    desktopProps?: DesktopPaginatedSelectorProps,
    mobileProps?: MobilePaginatedProps
}

function paginatedSelector({ resolution, desktopProps, mobileProps }: PaginatedSelectorProps) {

    const paginatedSelectorStrategy = {
        desktop: () => desktopProps ? <DesktopPaginated {...desktopProps} /> : null,
        mobile: () => mobileProps ? <MobilePaginated {...mobileProps} /> : null
    };

    const currentStrategy = resolution >= PAGINATION_DESKTOP_MIN_WIDTH ? "desktop" : "mobile";

    return paginatedSelectorStrategy[currentStrategy]();

}

export default paginatedSelector;
