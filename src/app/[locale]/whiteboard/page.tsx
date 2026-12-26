import { permanentRedirect } from "next/navigation";

type Props = { params: Promise<{ locale: string }> };

export default async function PublicWhiteboardRedirect({ params }: Props) {
  await params;
  permanentRedirect("/arabic-board.html");
}
