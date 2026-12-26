import { WhiteboardBoard } from "@/components/whiteboard/whiteboard-board";

type Props = { params: Promise<{ locale: string }> };

export default async function TeacherWhiteboardPage({ params }: Props) {
  const { locale } = await params;
  return <WhiteboardBoard locale={locale} mode="public" />;
}
