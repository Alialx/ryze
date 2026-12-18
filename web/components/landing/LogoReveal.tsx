import Image from "next/image";

/** The Ryze logo fades and scales in. Styles are in globals.css. */
export function LogoReveal() {
  return (
    <div className="logo-reveal">
      <Image
        src="/brand/ryze-horizontal.svg"
        alt="Ryze"
        width={156}
        height={48}
        className="h-10 w-auto sm:h-12"
        loading="eager"
        unoptimized
      />
    </div>
  );
}
