import { NothingToShow } from "@/components/competition/Page";
import SkylcnScope from "@/components/skylcn/SkylcnScope";

// Core gives one answer for a Competition that has not started, one whose table is not open to
// everyone, a cancelled one and a wrong address, so the page names none of them as the reason.
export default function NotFound() {
  return (
    <SkylcnScope wide>
      <NothingToShow
        title="Gösterilecek bir sonuç yok"
        description="Yarışma başlamamış, tablosu herkese açılmamış ya da bağlantı yanlış olabilir."
      />
    </SkylcnScope>
  );
}
