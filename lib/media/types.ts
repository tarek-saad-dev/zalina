/**
 * Normalized CMS media shapes for the public site.
 * Snake_case API fields are normalized once here — UI never reads them raw.
 *
 * Backend contract (Booking Domain / CMS MediaAsset):
 *   cover_image: MediaAsset | null
 *   gallery: MediaAsset[]
 *   media: MediaAsset[]
 */

export const CMS_MEDIA_OWNERS = [
  "accommodation",
  "bubble",
  "zone",
  "experience",
] as const;

export type CmsMediaOwner = (typeof CMS_MEDIA_OWNERS)[number];

/** Plural aliases accepted by GET /media/{model_type}/{model_id}. */
export const CMS_MEDIA_OWNER_ALIASES: Record<string, CmsMediaOwner> = {
  accommodation: "accommodation",
  accommodations: "accommodation",
  bubble: "bubble",
  bubbles: "bubble",
  zone: "zone",
  zones: "zone",
  experience: "experience",
  experiences: "experience",
};

export interface CmsMedia {
  id: number;
  url: string;
  thumbnailUrl?: string | null;
  mimeType?: string | null;
  width?: number | null;
  height?: number | null;
  title?: string | null;
  titleAr?: string | null;
  titleEn?: string | null;
  altText?: string | null;
  altTextAr?: string | null;
  altTextEn?: string | null;
  caption?: string | null;
  captionAr?: string | null;
  captionEn?: string | null;
  collectionName?: string | null;
  isCover: boolean;
  sortOrder: number;
  fileName?: string | null;
  size?: number | null;
}

/**
 * Raw MediaAsset as returned by the API on cover_image / gallery / media.
 * This is the production contract — not a URL string.
 */
export interface MediaAsset {
  id: number;
  url: string;
  thumbnail_url?: string | null;
  file_name?: string | null;
  mime_type?: string | null;
  size?: number | null;
  width?: number | null;
  height?: number | null;
  title?: string | null;
  title_ar?: string | null;
  title_en?: string | null;
  alt_text?: string | null;
  alt_text_ar?: string | null;
  alt_text_en?: string | null;
  caption?: string | null;
  caption_ar?: string | null;
  caption_en?: string | null;
  collection_name?: string | null;
  is_cover?: boolean | null;
  sort_order?: number | null;
}

/** @deprecated Prefer MediaAsset — kept as alias for older imports. */
export type RawApiMedia = Partial<MediaAsset> & {
  /** Legacy alias some payloads used instead of `url`. */
  original_url?: string | null;
};

export type GalleryItemRaw = MediaAsset | RawApiMedia;

/**
 * Any catalog entity that may carry nested media fields.
 * Prefer these over GET /media when sufficient.
 */
export interface MediaBearingEntity {
  cover_image?: MediaAsset | RawApiMedia | null;
  gallery?: GalleryItemRaw[] | null;
  media?: Array<MediaAsset | RawApiMedia> | null;
}

export interface ResolveCoverOptions {
  /** Localized entity name for alt fallback (not used for URL selection). */
  entityName?: string | null;
  /** Contextual alt when media has no alt_text and no entity name. */
  contextualAlt?: string | null;
  /** When true, prefer thumbnail_url for compact cards. */
  preferThumbnail?: boolean;
}

export interface ResolvedImage {
  url: string;
  alt: string;
  width?: number | null;
  height?: number | null;
  media: CmsMedia | null;
  isFallback: boolean;
}
