import { DraftingHome } from "@/components/drafting/DraftingHome";
import { PageHeader } from "@/components/Placeholder";

export default function DraftingPage() {
  return (
    <>
      <PageHeader title="Drafting" description="Prepare picks and bans, run the draft and plan the game" />
      <DraftingHome />
    </>
  );
}
