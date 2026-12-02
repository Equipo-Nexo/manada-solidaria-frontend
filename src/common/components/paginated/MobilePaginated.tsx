import { useEffect, useRef } from "react";
import PawLoader from "../pawLoader/PawLoader";
import type { MobilePaginatedProps } from "./PaginatedSelector";
import * as S from "./MobilePaginated.styles";

function getScrollRoot(element: HTMLElement): HTMLElement | null {
    let parent = element.parentElement;
    while (parent && parent !== document.body && parent !== document.documentElement) {
        if (/(auto|scroll|overlay)/.test(window.getComputedStyle(parent).overflowY)) {
            return parent;
        }
        parent = parent.parentElement;
    }
    return null;
}

export default function MobilePaginated({
    hasNextPage,
    isLoadingMore,
    onLoadMore,
    loadMoreError,
}: MobilePaginatedProps) {
    const endOfListRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const endOfList = endOfListRef.current;
        if (!endOfList || !hasNextPage || isLoadingMore || loadMoreError) return;

        let active = true;
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (active && entry?.isIntersecting) {
                    active = false;
                    observer.disconnect();
                    onLoadMore();
                }
            },
            { root: getScrollRoot(endOfList), rootMargin: "0px 0px 200px 0px" },
        );

        observer.observe(endOfList);
        return () => {
            active = false;
            observer.disconnect();
        };
    }, [hasNextPage, isLoadingMore, onLoadMore, loadMoreError]);

    return (
        <>
            {hasNextPage && (
                <S.EndOfList ref={endOfListRef} aria-hidden="true" />
            )}
            {isLoadingMore && (
                <S.LoadingContainer>
                    <PawLoader size="small" label="Cargando más publicaciones..." />
                </S.LoadingContainer>
            )}
            {loadMoreError && (
                <S.ErrorContainer role="alert">
                    <p>No se pudieron cargar más publicaciones.</p>
                    <S.RetryButton
                        type="button"
                        disabled={isLoadingMore}
                        onClick={loadMoreError.onRetry}
                    >
                        Reintentar
                    </S.RetryButton>
                </S.ErrorContainer>
            )}
        </>
    );
}
