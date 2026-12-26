import { requireRole } from "@/lib/authorization";
import { WhiteboardBoard } from "@/components/whiteboard/whiteboard-board";

type Props = { params: Promise<{ locale: string }> };

export default async function StudentWhiteboardPage({ params }: Props) {
  const { locale } = await params;
  await requireRole(locale, ["STUDENT"]);
  return <WhiteboardBoard locale={locale} mode="student" />;
}
