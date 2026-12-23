import { ErrorScene, StatusPage, pickErrorSceneVariant, statusSceneVariant } from "@skylab-kulubu/skylcn-ui";
import { House, RotateCw } from "lucide-react";
import LinkButton from "@/components/skylcn/LinkButton";

// The column of /yarisma/[slug] and /seri/[slug], as wide as a certificate's.
export function ResultPage({ children }: { children: React.ReactNode }) {
  return (
    <section className="mx-auto flex w-full max-w-xl flex-1 flex-col px-5 pt-10 pb-12">
      {children}
      <div className="mt-8">
        <HomeButton label="SKY LAB ana sayfası" />
      </div>
    </section>
  );
}

function HomeButton({ label }: { label: string }) {
  return (
    <LinkButton href="/">
      <House aria-hidden="true" />
      {label}
    </LinkButton>
  );
}

// Nothing to show, or core cannot be read: the club's error scene above the page's own words,
// as on /sertifika. An empty href is the page itself, its query included.
export function NothingToShow({
  unavailable = false,
  title,
  description,
}: {
  unavailable?: boolean;
  title: string;
  description: string;
}) {
  return (
    <StatusPage
      as="div"
      className="min-h-0 flex-1 bg-transparent px-5 pt-10 pb-12"
      scene={
        unavailable ? (
          <ErrorScene kind="unavailable" variant={statusSceneVariant("unavailable", 503)} />
        ) : (
          <ErrorScene kind="notFound" variant={pickErrorSceneVariant("notFound")} />
        )
      }
      title={title}
      description={description}
    >
      <LinkButton href="" variant="primary">
        <RotateCw aria-hidden="true" />
        Yeniden dene
      </LinkButton>
      <HomeButton label="Ana sayfaya dön" />
    </StatusPage>
  );
}
