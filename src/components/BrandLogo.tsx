interface BrandSvgProps {
  className?: string;
}

export function BrandSymbol({ className }: BrandSvgProps) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="29 38 198 180"
      fill="var(--accent-blue)"
      fillRule="evenodd"
      className={className}
      aria-hidden="true"
    >
      <path d="M 56.09 130.56 L 100.29 54 A 32 32 0 0 1 155.71 54 L 185.85 106.2 C 146 102 110 142 56.09 130.56 Z" />
      <path d="M 34.65 167.68 C 114 181 152 141 205.27 139.84 L 222.69 170 A 32 32 0 0 1 194.97 218 L 61.03 218 A 32 32 0 0 1 33.31 170 L 34.65 167.68 Z" />
    </svg>
  );
}

/**
 * Pixel-grid-aligned 61×11 custom AutoSCA logotype for crisp 1x/1.25x UI rendering
 * (integer vertical/horizontal stems eliminate subpixel grey anti-aliasing halos).
 */
export function BrandWordmark({ className }: BrandSvgProps) {
  return (
    <svg
      width="61"
      height="11"
      viewBox="0 0 61 11"
      fill="currentColor"
      fillRule="evenodd"
      className={className}
      aria-hidden="true"
    >
      <path d="M 0 11 L 2.42 1.59 A 2.15 2.15 0 0 1 6.58 1.59 L 9 11 H 6.98 L 6.45 9 H 2.55 L 2.02 11 Z M 3.09 7 H 5.91 L 4.5 2.4 Z" />
      <path d="M 10 3 H 12 V 8.2 A 0.8 0.8 0 0 0 12.8 9 H 15 V 3 H 17 V 11 H 12.5 A 2.5 2.5 0 0 1 10 8.5 Z" />
      <path d="M 19 1 H 21 V 3 H 23 V 5 H 21 V 8.3 A 0.7 0.7 0 0 0 21.7 9 H 23 V 11 H 21.2 A 2.2 2.2 0 0 1 19 8.8 V 5 H 18 V 3 H 19 Z" />
      <path d="M 26.5 3 H 28.5 A 2.5 2.5 0 0 1 31 5.5 V 8.5 A 2.5 2.5 0 0 1 28.5 11 H 26.5 A 2.5 2.5 0 0 1 24 8.5 V 5.5 A 2.5 2.5 0 0 1 26.5 3 Z M 26.7 5 A 0.7 0.7 0 0 0 26 5.7 V 8.3 A 0.7 0.7 0 0 0 26.7 9 H 28.3 A 0.7 0.7 0 0 0 29 8.3 V 5.7 A 0.7 0.7 0 0 0 28.3 5 Z" />
      <path d="M 41 0 V 2 H 35.8 A 0.8 0.8 0 0 0 35 2.8 V 3.2 A 0.8 0.8 0 0 0 35.8 4 H 38.5 A 2.5 2.5 0 0 1 41 6.5 V 8.5 A 2.5 2.5 0 0 1 38.5 11 H 33 V 9 H 38.2 A 0.8 0.8 0 0 0 39 8.2 V 6.8 A 0.8 0.8 0 0 0 38.2 6 H 35.5 A 2.5 2.5 0 0 1 33 3.5 V 2.5 A 2.5 2.5 0 0 1 35.5 0 Z" />
      <path d="M 51 0 V 2 H 46 A 1 1 0 0 0 45 3 V 8 A 1 1 0 0 0 46 9 H 51 V 11 H 46 A 3 3 0 0 1 43 8 V 3 A 3 3 0 0 1 46 0 Z" />
      <path d="M 52 11 L 54.42 1.59 A 2.15 2.15 0 0 1 58.58 1.59 L 61 11 H 58.98 L 58.45 9 H 54.55 L 54.02 11 Z M 55.09 7 H 57.91 L 56.5 2.4 Z" />
    </svg>
  );
}
