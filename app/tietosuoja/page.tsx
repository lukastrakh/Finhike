import { ComingSoon, comingSoonMetadata } from "@/components/pages/coming-soon";

export const generateMetadata = () => comingSoonMetadata("tietosuoja");

export default function Page() {
  return <ComingSoon page="tietosuoja" />;
}
