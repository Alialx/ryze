import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { Providers } from "@/app/providers";
import { AccessForm } from "@/components/access/AccessForm";

export const metadata: Metadata = { title: "Enter your access code | Ryze" };

export default function AccessPage() {
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-[34rem] flex-col items-center justify-center gap-8 px-4 py-12">
      <Link
        href="/"
        aria-label="Back to the Ryze landing page"
        className="rise rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
      >
        <Image src="/brand/ryze-horizontal.svg" alt="" width={130} height={40} className="h-10 w-auto" loading="eager" unoptimized />
      </Link>
      <Providers>
        <AccessForm />
      </Providers>
    </main>
  );
}
