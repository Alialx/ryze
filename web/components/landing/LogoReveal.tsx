import Image from "next/image";

/** The Ryze logo fades in, then one sweep of light crosses it. Styles are in globals.css. */
export function LogoReveal() {
  return (
    <div className="logo-reveal relative overflow-hidden">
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
