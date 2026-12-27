/*
 * The one look for every text box and drop-down (docs/BRIEF.md "Shapes and spacing"):
 * a soft edge, light hints, and light purple while in use. Give each field a label or an aria-label.
 */

/** A field that draws its own edge. Set the height where it's used. */
export const FIELD_CLASS =
  "w-full min-w-0 rounded-[12px] border border-field bg-card px-3 text-sm outline-none transition-[border-color,box-shadow] placeholder:text-placeholder hover:border-purple-soft focus-visible:border-purple-soft focus-visible:ring-3 focus-visible:ring-purple-tint data-popup-open:border-purple-soft data-popup-open:ring-3 data-popup-open:ring-purple-tint disabled:bg-secondary disabled:text-muted-foreground disabled:hover:border-field aria-invalid:border-invalid aria-invalid:ring-2 aria-invalid:ring-invalid";

/** The same edge for a box that holds a field and its icons or buttons. Set the shape where it's used. */
export const FIELD_BOX_CLASS =
  "border border-field bg-card transition-[border-color,box-shadow] hover:border-purple-soft focus-within:border-purple-soft focus-within:ring-3 focus-within:ring-purple-tint";

/** The field inside such a box. */
export const BARE_FIELD_CLASS = "min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-placeholder";
