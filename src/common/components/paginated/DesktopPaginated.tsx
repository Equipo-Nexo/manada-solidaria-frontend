import { ChevronRight, PawPrint } from "@/common/icons";
import * as S from "./DesktopPaginatedStyles";
import type { DesktopPaginatedSelectorProps } from "./PaginatedSelector";

const PAW_COUNT = 5;

export default function DesktopPaginated({
  totalPages,
  currentPage,
  onPageChange,
}: DesktopPaginatedSelectorProps) {
  if (totalPages <= 0) return null;

  return (
    <S.DesktopPaginatedContainer aria-label="Paginación">
      <S.PageControls>
        <S.NavigationButton
          type="button"
          aria-label="Página anterior"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
        >
          <S.ChevronLeft width={18} height={18} aria-hidden="true" />
        </S.NavigationButton>

        <S.PawTrail aria-hidden="true">
          {Array.from({ length: PAW_COUNT }, (_, index) => (
            <S.PawStep key={index}>
              <PawPrint width={22} height={22} />
            </S.PawStep>
          ))}
        </S.PawTrail>

        <S.NavigationButton
          type="button"
          aria-label="Página siguiente"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
        >
          <ChevronRight width={18} height={18} aria-hidden="true" />
        </S.NavigationButton>
      </S.PageControls>
      <S.PageSummary aria-live="polite" aria-atomic="true">
        Página {currentPage} / {totalPages}
      </S.PageSummary>
    </S.DesktopPaginatedContainer>
  );
}
