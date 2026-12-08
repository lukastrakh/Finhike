import { ComingSoon, comingSoonMetadata } from "@/components/pages/coming-soon";

export const generateMetadata = () => comingSoonMetadata("kayttoehdot");

export default function Page() {
  return <ComingSoon page="kayttoehdot" />;
}
