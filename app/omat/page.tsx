import { ComingSoon, comingSoonMetadata } from "@/components/pages/coming-soon";

export const generateMetadata = () => comingSoonMetadata("omat");

export default function Page() {
  return <ComingSoon page="omat" />;
}
