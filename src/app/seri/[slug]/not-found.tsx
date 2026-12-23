import { NothingToShow } from "@/components/competition/Page";

export default function NotFound() {
  return (
    <NothingToShow
      title="Gösterilecek bir seri yok"
      description="Seri herkese açılmamış, seçilen dönem kaldırılmış ya da bağlantı yanlış olabilir."
    />
  );
}
