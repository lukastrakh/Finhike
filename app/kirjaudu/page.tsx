import { ComingSoon, comingSoonMetadata } from "@/components/pages/coming-soon";

export const generateMetadata = () => comingSoonMetadata("kirjaudu");

export default function Page() {
  return <ComingSoon page="kirjaudu" />;
}
