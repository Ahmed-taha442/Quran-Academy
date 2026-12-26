"use client";

import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";

type Point = { x: number; y: number };
type Stroke = { id: string; color: string; width: number; opacity: number; points: Point[] };
type BoardText = { id: string; text: string; x: number; y: number; size: number; color: string };
type BoardState = { background: "plain" | "grid" | "ruled" | "arabic-lines"; strokes: Stroke[]; texts: BoardText[]; celebration?: { id: string; kind: "bravo" | "clap" | "star" } };
type Props = { locale: string; mode: "public" };

const blankBoard: BoardState = { background: "arabic-lines", strokes: [], texts: [] };
const colors = ["#174f3c", "#b42318", "#175cd3", "#8a5a00", "#151515"];
const celebrationBits = ["🎈", "🎉", "⭐", "👏", "✨", "🎊", "🌟", "🟢", "🎈", "💚", "🎉", "✨"];

function asBoardState(value: unknown): BoardState {
  if (!value || typeof value !== "object") return blankBoard;
  const candidate = value as Partial<BoardState>;
  const background = ["plain", "grid", "ruled", "arabic-lines"].includes(candidate.background ?? "")
    ? candidate.background as BoardState["background"]
    : blankBoard.background;
  return {
    background,
    strokes: Array.isArray(candidate.strokes) ? candidate.strokes.slice(-40) : [],
    texts: Array.isArray(candidate.texts) ? candidate.texts.slice(-100) : [],
    celebration: candidate.celebration,
  };
}

export function WhiteboardBoard({ locale, mode }: Props) {
  const isArabic = locale === "ar";
  const isTeacher = mode === "public";
  const svgRef = useRef<SVGSVGElement>(null);
  const currentStroke = useRef<Stroke | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const boardRef = useRef<BoardState>(blankBoard);
  const dirtyRef = useRef(false);
  const lastCelebration = useRef<string | null>(null);
  const [boardId, setBoardId] = useState<string | null>(null);
  const [board, setBoard] = useState<BoardState>(blankBoard);
  const [tool, setTool] = useState<"pen" | "arabic" | "marker" | "eraser">("pen");
  const [color, setColor] = useState(colors[0]);
  const [width, setWidth] = useState(5);
  const [textInput, setTextInput] = useState("");
  const [textMode, setTextMode] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [celebration, setCelebration] = useState<BoardState["celebration"]>();
  const [history, setHistory] = useState<BoardState[]>([]);
  const [future, setFuture] = useState<BoardState[]>([]);

  useEffect(() => { boardRef.current = board; }, [board]);

  const copy = isArabic
    ? {
        title: "السبورة التفاعلية", captionTeacher: "ارسم واكتب مباشرة — السبورة مفتوحة لكل زوار الموقع.",
        pen: "قلم", arabicPen: "خط عربي", marker: "هايلايتر", eraser: "ممحاة", undo: "تراجع", redo: "إعادة", text: "كتابة نص", addText: "أضف النص", textPlaceholder: "اكتب حرفًا أو كلمة عربية", background: "الخلفية", plain: "بيضاء", grid: "شبكة", ruled: "مسطر", letterLines: "سطور الحروف", width: "السُمك", recognize: "تعرّف على الحرف بالذكاء الاصطناعي", bravo: "أحسنت! 🎈", clap: "تصفيق 👏", star: "نجمة ⭐", save: "يحفظ تلقائيًا", loading: "جارٍ فتح السبورة…", noBoard: "لم يفتح معلمك السبورة بعد. ارجع لاحقًا أو تواصل معه.", unavailable: "السبورة غير متاحة الآن.", noKey: "أضف AI_GATEWAY_API_KEY في Vercel لتفعيل التعرف بالذكاء الاصطناعي.", recognized: "الحرف المتوقع:", aiError: "تعذر التعرف الآن. ارسم حرفًا واحدًا واضحًا وأعد المحاولة.", clear: "مسح السبورة", export: "تنزيل PNG", connecting: "جارٍ الاتصال…", textAdded: "تمت إضافة النص إلى السبورة.", saveFailed: "تعذر الحفظ. تحقق من اتصالك.", shortcut: "اختصارات: P قلم · A خط عربي · E ممحاة · Ctrl+Z تراجع",
      }
    : {
        title: "Interactive whiteboard", captionTeacher: "Draw and write together — this board is open to every site visitor.",
        pen: "Pen", arabicPen: "Arabic ink", marker: "Marker", eraser: "Eraser", undo: "Undo", redo: "Redo", text: "Add text", addText: "Place text", textPlaceholder: "Type an Arabic letter or word", background: "Paper", plain: "Plain", grid: "Grid", ruled: "Ruled", letterLines: "Arabic lines", width: "Width", recognize: "Recognize letter with AI", bravo: "Bravo! 🎈", clap: "Applause 👏", star: "Star ⭐", save: "Auto-saved", loading: "Opening whiteboard…", noBoard: "Your teacher has not opened a whiteboard yet. Check back soon.", unavailable: "Whiteboard is unavailable right now.", noKey: "Add AI_GATEWAY_API_KEY in Vercel to enable AI recognition.", recognized: "Likely letter:", aiError: "Could not recognize it. Draw one clear letter and try again.", clear: "Clear board", export: "Download PNG", connecting: "Connecting…", textAdded: "Text added to the board.", saveFailed: "Could not save. Check your connection.", shortcut: "Shortcuts: P pen · A Arabic ink · E eraser · Ctrl+Z undo",
      };

  const loadBoard = useCallback(async (create: boolean) => {
    try {
      const response = await fetch("/api/whiteboard", {
        method: create ? "POST" : "GET",
        cache: "no-store",
        headers: create ? { "Content-Type": "application/json" } : undefined,
        body: create ? JSON.stringify({ title: isArabic ? "سبورة شرح الحروف" : "Arabic letters lesson" }) : undefined,
      });
      const data = await response.json() as { board?: { id: string; state: unknown }; error?: string };
      if (!response.ok || !data.board) {
        setMessage(response.status === 404 ? copy.noBoard : data.error ?? copy.unavailable);
        setLoaded(true);
        return;
      }
      setBoardId(data.board.id);
      setBoard(asBoardState(data.board.state));
      dirtyRef.current = false;
      setMessage("");
      setLoaded(true);
    } catch {
      setMessage(copy.unavailable);
      setLoaded(true);
    }
  }, [copy.noBoard, copy.unavailable, isArabic]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadBoard(isTeacher); }, 0);
    return () => window.clearTimeout(timer);
  }, [isTeacher, loadBoard]);

  useEffect(() => {
    const timer = setInterval(() => {
      void fetch("/api/whiteboard", { cache: "no-store" })
        .then((response) => response.ok ? response.json() : null)
        .then((data: { board?: { id: string; state: unknown } } | null) => {
          if (!data?.board) return;
          setBoardId(data.board.id);
          const next = asBoardState(data.board.state);
          if (!dirtyRef.current) setBoard(next);
          setMessage("");
          if (next.celebration && next.celebration.id !== lastCelebration.current) {
            lastCelebration.current = next.celebration.id;
            setCelebration(next.celebration);
            window.setTimeout(() => setCelebration(undefined), 3200);
          }
        })
        .catch(() => undefined);
    }, 4000);
    return () => clearInterval(timer);
  }, [isTeacher]);

  useEffect(() => {
    if (!isTeacher || !boardId || !loaded) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void fetch("/api/whiteboard", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: boardId, state: board }),
      }).then((response) => {
        if (!response.ok) setMessage(copy.saveFailed);
        else {
          if (boardRef.current === board) dirtyRef.current = false;
          setMessage("");
        }
      }).catch(() => setMessage(copy.saveFailed));
    }, 500);
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current); };
  }, [board, boardId, copy.saveFailed, isTeacher, loaded]);

  const updateBoard = (next: BoardState) => {
    dirtyRef.current = true;
    setHistory((current) => [...current.slice(-29), board]);
    setFuture([]);
    setBoard(next);
  };

  const undo = () => {
    const previous = history.at(-1);
    if (!previous) return;
    setFuture((current) => [board, ...current].slice(0, 30));
    setHistory((current) => current.slice(0, -1));
    dirtyRef.current = true;
    setBoard(previous);
  };

  const redo = () => {
    const next = future[0];
    if (!next) return;
    setHistory((current) => [...current, board].slice(-30));
    setFuture((current) => current.slice(1));
    dirtyRef.current = true;
    setBoard(next);
  };

  const pointFromEvent = (event: ReactPointerEvent<SVGSVGElement>): Point => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, ((event.clientX - bounds.left) / bounds.width))),
      y: Math.max(0, Math.min(1, ((event.clientY - bounds.top) / bounds.height))),
    };
  };

  const beginStroke = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!isTeacher || textMode) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dirtyRef.current = true;
    setHistory((current) => [...current.slice(-29), board]);
    setFuture([]);
    const point = pointFromEvent(event);
    currentStroke.current = {
      id: crypto.randomUUID(),
      color: tool === "eraser" ? "#ffffff" : color,
      width: tool === "eraser" ? width * 4 : tool === "arabic" ? width * 1.8 : width,
      opacity: tool === "marker" ? 0.28 : 1,
      points: [point],
    };
    setBoard((current) => ({ ...current, strokes: [...current.strokes, currentStroke.current as Stroke].slice(-40) }));
  };

  const moveStroke = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!currentStroke.current) return;
    const stroke = currentStroke.current;
    const nextPoint = pointFromEvent(event);
    stroke.points = [...stroke.points, nextPoint].slice(-1000);
    dirtyRef.current = true;
    setBoard((current) => ({ ...current, strokes: current.strokes.map((item) => item.id === stroke.id ? stroke : item) }));
  };

  const endStroke = () => { currentStroke.current = null; };

  const onCanvasClick = (event: ReactMouseEvent<SVGSVGElement>) => {
    if (!isTeacher || !textMode || !textInput.trim()) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const item: BoardText = {
      id: crypto.randomUUID(), text: textInput.trim().slice(0, 80),
      x: (event.clientX - bounds.left) / bounds.width,
      y: (event.clientY - bounds.top) / bounds.height,
      size: 42, color,
    };
    updateBoard({ ...board, texts: [...board.texts, item].slice(-100) });
    setTextMode(false);
    setMessage(copy.textAdded);
  };

  const celebrate = (kind: "bravo" | "clap" | "star") => {
    const event = { id: crypto.randomUUID(), kind };
    setCelebration(event);
    window.setTimeout(() => setCelebration(undefined), 3200);
    updateBoard({ ...board, celebration: event });
  };

  const recognizeLetter = async () => {
    const svg = svgRef.current;
    if (!svg || !board.strokes.length) return;
    setAiBusy(true);
    setMessage("");
    try {
      const serialized = new XMLSerializer().serializeToString(svg);
      const blob = new Blob([serialized], { type: "image/svg+xml;charset=utf-8" });
      if (blob.size > 1_000_000) throw new Error("large");
      const imageUrl = URL.createObjectURL(blob);
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const picture = new Image();
        picture.onload = () => resolve(picture);
        picture.onerror = () => reject(new Error("image"));
        picture.src = imageUrl;
      });
      const canvas = document.createElement("canvas");
      canvas.width = 960; canvas.height = 650;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("image");
      context.fillStyle = "#ffffff"; context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const imageData = canvas.toDataURL("image/png");
      URL.revokeObjectURL(imageUrl);
      const response = await fetch("/api/whiteboard/recognize", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: imageData }),
      });
      const data = await response.json() as { letter?: string; error?: string };
      if (!response.ok || !data.letter) throw new Error(data.error ?? "recognition");
      setTextInput(data.letter);
      setTextMode(true);
      setTool("arabic");
      setMessage(`${copy.recognized} ${data.letter} — ${isArabic ? "اضغط على مكان وضعه" : "click where you want to place it"}`);
      celebrate("star");
    } catch (error) {
      setMessage(error instanceof Error && error.message === "AI_NOT_CONFIGURED" ? copy.noKey : copy.aiError);
    } finally {
      setAiBusy(false);
    }
  };

  const exportPng = async () => {
    const svg = svgRef.current;
    if (!svg) return;
    const xml = new XMLSerializer().serializeToString(svg);
    const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml;charset=utf-8" }));
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 1920; canvas.height = 1300;
      const context = canvas.getContext("2d");
      if (context) {
        context.fillStyle = "#ffffff"; context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const link = document.createElement("a"); link.download = "noon-whiteboard.png"; link.href = canvas.toDataURL("image/png"); link.click();
      }
      URL.revokeObjectURL(url);
    };
    image.src = url;
  };

  useEffect(() => {
    if (!isTeacher) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") { event.preventDefault(); undo(); }
      if (event.key.toLowerCase() === "p") setTool("pen");
      if (event.key.toLowerCase() === "a") setTool("arabic");
      if (event.key.toLowerCase() === "e") setTool("eraser");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const viewBox = "0 0 960 650";
  const paper = board.background === "plain" ? "#ffffff" : board.background === "grid" ? "url(#grid)" : board.background === "ruled" ? "url(#ruled)" : "url(#arabic-lines)";

  return (
    <main dir={isArabic ? "rtl" : "ltr"} className="mx-auto max-w-[96rem] px-3 py-5 sm:px-5 lg:px-8">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3 rounded-3xl bg-gradient-to-br from-[#0d5545] via-[#0c5949] to-[#143b35] p-5 text-white shadow-lg sm:p-7">
        <div><p className="text-xs font-bold uppercase tracking-[0.15em] text-emerald-100">NOON · INTERACTIVE CLASSROOM</p><h1 className="mt-2 text-2xl font-bold sm:text-3xl">{copy.title}</h1><p className="mt-1 text-sm leading-6 text-emerald-50/90">{copy.captionTeacher}</p></div>
        {isTeacher && <span className="rounded-full bg-white/10 px-3 py-2 text-xs font-semibold text-emerald-50">● {copy.save}</span>}
      </header>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm">
          {isTeacher && <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 p-3 sm:p-4">
            {([["pen", copy.pen, "✎"], ["arabic", copy.arabicPen, "🖋"], ["marker", copy.marker, "▰"], ["eraser", copy.eraser, "⌫"]] as const).map(([id, label, icon]) => <button key={id} type="button" aria-pressed={tool === id} onClick={() => { setTextMode(false); setTool(id); }} className={`min-h-10 rounded-xl px-3 text-sm font-semibold transition ${tool === id ? "bg-[#0d5545] text-white" : "bg-stone-100 text-stone-700 hover:bg-stone-200"}`}>{icon} {label}</button>)}
            <button type="button" aria-pressed={textMode} onClick={() => setTextMode((value) => !value)} className={`min-h-10 rounded-xl px-3 text-sm font-semibold ${textMode ? "bg-[#0d5545] text-white" : "bg-stone-100 text-stone-700"}`}>T {copy.text}</button>
            <span className="mx-1 hidden h-7 w-px bg-stone-200 sm:block" />
            {colors.map((value) => <button key={value} type="button" aria-label={`${isArabic ? "اللون" : "Color"} ${value}`} aria-pressed={color === value} onClick={() => setColor(value)} className={`size-8 rounded-full border-2 ${color === value ? "border-stone-900 ring-2 ring-stone-300" : "border-white ring-1 ring-stone-200"}`} style={{ backgroundColor: value }} />)}
            <label className="ms-auto flex items-center gap-2 text-xs font-medium text-stone-600">{copy.width}<input type="range" min="2" max="12" value={width} onChange={(event) => setWidth(Number(event.target.value))} aria-label={copy.width} /></label>
            <button type="button" onClick={undo} disabled={!history.length} className="min-h-9 rounded-lg border border-stone-200 px-3 text-xs font-semibold disabled:opacity-40">↶ {copy.undo}</button>
            <button type="button" onClick={redo} disabled={!future.length} className="min-h-9 rounded-lg border border-stone-200 px-3 text-xs font-semibold disabled:opacity-40">↷ {copy.redo}</button>
          </div>}

          {isTeacher && textMode && <form className="flex gap-2 border-b border-stone-100 p-3" onSubmit={(event) => { event.preventDefault(); setMessage(isArabic ? "اضغط على السبورة لتحديد مكان النص." : "Click the board to place the text."); }}>
            <input dir="auto" value={textInput} onChange={(event) => setTextInput(event.target.value)} placeholder={copy.textPlaceholder} className="h-11 min-w-0 flex-1 rounded-xl border border-stone-200 px-3 font-arabic text-lg outline-none focus:border-emerald-700" />
            <button type="submit" className="rounded-xl bg-emerald-50 px-4 text-sm font-semibold text-emerald-950">{copy.addText}</button>
          </form>}

          <div className="relative bg-stone-100 p-2 sm:p-4">
            {!loaded && <div className="absolute inset-0 z-10 grid place-items-center bg-white/90 text-sm font-medium text-stone-600">{copy.loading}</div>}
            {loaded && !boardId && !isTeacher && <div className="absolute inset-0 z-10 grid place-items-center bg-white/95 p-8 text-center text-sm text-stone-600">{message || copy.noBoard}</div>}
            <svg ref={svgRef} viewBox={viewBox} preserveAspectRatio="none" role="img" aria-label={copy.title} onPointerDown={beginStroke} onPointerMove={moveStroke} onPointerUp={endStroke} onPointerCancel={endStroke} onClick={onCanvasClick} className={`block aspect-[1.477] w-full rounded-xl border border-stone-200 bg-white shadow-inner ${isTeacher ? (textMode ? "cursor-text" : "cursor-crosshair") : ""}`} style={{ touchAction: "none" }}>
              <defs>
                <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M 40 0 L 0 0 0 40" fill="none" stroke="#dce4e4" strokeWidth="1" /></pattern>
                <pattern id="ruled" width="960" height="42" patternUnits="userSpaceOnUse"><path d="M 0 41.5 H 960" stroke="#c9d8ea" strokeWidth="1.5" /></pattern>
                <pattern id="arabic-lines" width="960" height="76" patternUnits="userSpaceOnUse"><path d="M 0 74 H 960" stroke="#b9cbbb" strokeWidth="1.6" /><path d="M 0 49 H 960" stroke="#e4e9e2" strokeDasharray="7 8" strokeWidth="1" /><path d="M 0 20 H 960" stroke="#f0e5d6" strokeWidth="1" /></pattern>
              </defs>
              <rect width="960" height="650" fill={paper} />
              {board.strokes.map((stroke) => <polyline key={stroke.id} points={stroke.points.map((point) => `${point.x * 960},${point.y * 650}`).join(" ")} fill="none" stroke={stroke.color} strokeWidth={stroke.width} strokeOpacity={stroke.opacity} strokeLinecap="round" strokeLinejoin="round" />)}
              {board.texts.map((item) => <text key={item.id} x={item.x * 960} y={item.y * 650} fill={item.color} fontFamily="Amiri, Noto Naskh Arabic, serif" fontWeight="700" fontSize={item.size} direction="rtl" unicodeBidi="plaintext">{item.text}</text>)}
            </svg>
            {celebration && <div aria-live="polite" className="pointer-events-none absolute inset-0 overflow-hidden">{celebrationBits.map((item, index) => <span key={`${celebration.id}-${index}`} className="whiteboard-confetti absolute animate-bounce text-3xl sm:text-5xl" style={{ left: `${6 + index * 8}%`, top: `${index % 2 ? 12 : 42}%`, animationDelay: `${index * 55}ms` }}>{item}</span>)}<div className="absolute inset-x-0 top-[42%] mx-auto w-fit rounded-2xl bg-white/95 px-6 py-3 text-2xl font-black text-emerald-900 shadow-xl sm:text-4xl">{celebration.kind === "star" ? "ممتاز! ⭐" : "أحسنت! Bravo! 🎈"}</div></div>}
          </div>

          {isTeacher && <div className="flex flex-wrap items-center gap-2 border-t border-stone-100 p-3 sm:px-4">
            <span className="me-auto text-xs text-stone-500">{copy.shortcut}</span>
            <button type="button" onClick={() => celebrate("bravo")} className="min-h-10 rounded-xl bg-amber-50 px-3 text-sm font-bold text-amber-950 hover:bg-amber-100">{copy.bravo}</button>
            <button type="button" onClick={() => celebrate("clap")} className="min-h-10 rounded-xl bg-rose-50 px-3 text-sm font-bold text-rose-900 hover:bg-rose-100">{copy.clap}</button>
            <button type="button" onClick={() => celebrate("star")} className="min-h-10 rounded-xl bg-sky-50 px-3 text-sm font-bold text-sky-900 hover:bg-sky-100">{copy.star}</button>
            <button type="button" onClick={() => updateBoard({ ...board, strokes: [], texts: [] })} className="min-h-10 rounded-xl border border-stone-200 px-3 text-sm font-semibold text-stone-700 hover:bg-stone-50">{copy.clear}</button>
            <button type="button" onClick={() => void exportPng()} className="min-h-10 rounded-xl border border-stone-200 px-3 text-sm font-semibold text-stone-700 hover:bg-stone-50">↓ {copy.export}</button>
          </div>}
        </div>

        <aside className="grid content-start gap-4">
          <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <h2 className="font-bold text-stone-900">{copy.background}</h2>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {([["plain", copy.plain], ["grid", copy.grid], ["ruled", copy.ruled], ["arabic-lines", copy.letterLines]] as const).map(([value, label]) => <button key={value} type="button" disabled={!isTeacher} aria-pressed={board.background === value} onClick={() => updateBoard({ ...board, background: value })} className={`min-h-10 rounded-xl border px-2 text-sm font-medium disabled:cursor-default ${board.background === value ? "border-emerald-800 bg-emerald-50 text-emerald-950" : "border-stone-200 text-stone-700 hover:bg-stone-50"}`}>{label}</button>)}
            </div>
          </section>

          {isTeacher && <section className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-4 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">SMART LETTER PRACTICE</p>
            <h2 className="mt-1 font-bold text-stone-900">{isArabic ? "جرّب رسم حرف واحد" : "Draw one Arabic letter"}</h2>
            <p className="mt-2 text-sm leading-6 text-stone-600">{isArabic ? "ارسم الحرف في مساحة فاضية، واضغط الزر ليقترح الذكاء الاصطناعي الحرف المكتوب." : "Draw a single letter in a clear area and ask AI to identify it."}</p>
            <button type="button" disabled={aiBusy || !loaded || !boardId} onClick={() => void recognizeLetter()} className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0d5545] px-3 text-sm font-bold text-white transition hover:bg-[#093d32] disabled:cursor-wait disabled:opacity-60">{aiBusy ? "✦ …" : "✦"} {copy.recognize}</button>
          </section>}

          {message && <p role="status" className="rounded-xl border border-stone-200 bg-white p-3 text-sm leading-6 text-stone-700">{message}</p>}
        </aside>
      </section>
    </main>
  );
}
