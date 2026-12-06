/**
 * Product-level brand configuration for Dorm Master.
 * Kept separate from school/tenant configuration (see src/config/school.ts).
 */
export interface BrandConfig {
  readonly productName: string;
  readonly displayName: string;
  readonly tagline: string;
  readonly poweredBy: string;
  readonly supportEmail: string;
  readonly noreplyEmail: string;
  readonly logos: {
    readonly emblem: string;
    readonly emblemMono: string;
    readonly emblemOutlined: string;
    readonly mark: string;
    readonly markMono: string;
    readonly appleTouchIcon: string;
    readonly appleTouchIconSvg: string;
    readonly ogImage: string;
  };
}

export const brandConfig: BrandConfig = {
  productName: "dorm-master",
  displayName: "Dorm Master",
  tagline: "Boarding & Dormitory Management System",
  poweredBy: "Powered by Dorm Master",
  supportEmail: "support@dorm-master.example",
  noreplyEmail: "noreply@dorm-master.local",
  logos: {
    emblem: "/brand/logo-emblem.svg",
    emblemMono: "/brand/logo-emblem-mono.svg",
    emblemOutlined: "/brand/logo-emblem-outlined.svg",
    mark: "/brand/logo-mark.svg",
    markMono: "/brand/logo-mark-mono.svg",
    appleTouchIcon: "/brand/apple-touch-icon.png",
    appleTouchIconSvg: "/brand/apple-touch-icon.svg",
    ogImage: "/brand/og-image.png",
  },
};
