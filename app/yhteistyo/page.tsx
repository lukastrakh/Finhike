import { ComingSoon, comingSoonMetadata } from "@/components/pages/coming-soon";

export const generateMetadata = () => comingSoonMetadata("yhteistyo");

export default function Page() {
  return <ComingSoon page="yhteistyo" />;
}
