import React from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";

const classNames = (...xs) => xs.filter(Boolean).join(" ");

export default function SeasonNavigation({
  currentSeason,
  availableSeasons,
  onSeasonChange,
  darkMode,
  minSeason,
}) {
  const currentIndex = availableSeasons.indexOf(currentSeason);
  // Oblicz pierwszy dostępny indeks (uwzględniając minSeason)
  const firstIndex = minSeason ? availableSeasons.findIndex(y => y >= minSeason) : 0;
  const lastIndex = availableSeasons.length - 1;

  const canGoPrev = currentIndex > firstIndex;
  const canGoNext = currentIndex < lastIndex;
  const canJumpFirst = canGoPrev;
  const canJumpLast = canGoNext;

  const btnClass = (enabled) => classNames(
    "w-7 h-7 sm:w-8 sm:h-8 rounded-lg border flex items-center justify-center e3d-btn transition-colors shrink-0",
    enabled
      ? darkMode
        ? "bg-white/5 border-white/10 hover:bg-white/15 hover:border-white/20"
        : "bg-black/5 border-black/10 hover:bg-black/10 hover:border-black/20"
      : "opacity-30 cursor-not-allowed"
  );

  return (
    <div role="group" aria-label="Wybór sezonu" className="flex items-center gap-1 text-xs sm:text-sm max-w-full overflow-x-auto pb-1">
      <button
        type="button"
        aria-label="Pierwszy sezon"
        onClick={() => canJumpFirst && onSeasonChange(availableSeasons[firstIndex])}
        disabled={!canJumpFirst}
        className={btnClass(canJumpFirst)}
        style={{ minWidth: 28, minHeight: 28 }}
        title={canJumpFirst ? `Pierwszy sezon (${availableSeasons[firstIndex]})` : ""}
      >
        <ChevronsLeft size={14} strokeWidth={2.5} />
      </button>
      <button
        type="button"
        aria-label="Poprzedni sezon"
        onClick={() => canGoPrev && onSeasonChange(availableSeasons[currentIndex - 1])}
        disabled={!canGoPrev}
        className={btnClass(canGoPrev)}
        style={{ minWidth: 28, minHeight: 28 }}
        title={canGoPrev ? `Poprzedni sezon (${availableSeasons[currentIndex - 1]})` : "Brak starszych sezonów"}
      >
        <ChevronLeft size={14} strokeWidth={2.5} />
      </button>

      <div
        className={classNames(
          "px-3 sm:px-4 py-1 rounded-lg border text-xs sm:text-sm font-bold min-w-[58px] sm:min-w-[60px] text-center shrink-0",
          darkMode
            ? "bg-white/5 border-white/10 text-gray-200"
            : "bg-black/5 border-black/10 text-gray-700"
        )}
      >
        {currentSeason}
      </div>

      <button
        type="button"
        aria-label="Następny sezon"
        onClick={() => canGoNext && onSeasonChange(availableSeasons[currentIndex + 1])}
        disabled={!canGoNext}
        className={btnClass(canGoNext)}
        style={{ minWidth: 28, minHeight: 28 }}
        title={canGoNext ? `Następny sezon (${availableSeasons[currentIndex + 1]})` : "To jest aktualny sezon"}
      >
        <ChevronRight size={14} strokeWidth={2.5} />
      </button>
      <button
        type="button"
        aria-label="Najnowszy sezon"
        onClick={() => canJumpLast && onSeasonChange(availableSeasons[lastIndex])}
        disabled={!canJumpLast}
        className={btnClass(canJumpLast)}
        style={{ minWidth: 28, minHeight: 28 }}
        title={canJumpLast ? `Najnowszy sezon (${availableSeasons[lastIndex]})` : ""}
      >
        <ChevronsRight size={14} strokeWidth={2.5} />
      </button>
    </div>
  );
}
