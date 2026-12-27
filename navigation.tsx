import React, {
  useRef,
  useEffect,
  useState,
  useLayoutEffect,
  createContext,
  useContext,
} from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import {
  BookOpen,
  CalendarDays,
  ChartLine,
  ClipboardCheck,
  Inbox,
  LayoutDashboard,
  Settings,
  SlidersHorizontal,
  Sun,
  X,
} from "lucide-react";
gsap.registerPlugin(useGSAP);
export const destinations = {
  Overview: LayoutDashboard,
  Today: Sun,
  Courses: BookOpen,
  Calendar: CalendarDays,
  Attendance: ClipboardCheck,
  Simulator: SlidersHorizontal,
  Analytics: ChartLine,
  Inbox,
  Settings,
};
type Destination = keyof typeof destinations;
export const Reduced = createContext(false);
export function useMedia(query: string) {
  const [active, set] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const q = matchMedia(query),
      update = () => set(q.matches);
    update();
    q.addEventListener("change", update);
    return () => q.removeEventListener("change", update);
  }, [query]);
  return active;
}
type MenuProps = {
  open: boolean;
  wide: boolean;
  page: Destination;
  counts: Partial<Record<Destination, number>>;
  close: () => void;
  go: (page: Destination) => void;
};
export function Navigation({ open, wide, page, counts, close, go }: MenuProps) {
  const dialog = useRef<HTMLDialogElement>(null),
    reduced = useContext(Reduced),
    rail = useRef<HTMLDivElement>(null);
  const limit = useRef<number>(0);
  const prev = useRef({ open, wide });
  useGSAP(
    () => {
      const el = rail.current,
        root = el?.parentElement;
      if (!root || !el) return;
      const from =
        parseFloat(getComputedStyle(root).getPropertyValue("--motion-width")) ||
        0;
      clearTimeout(limit.current);
      gsap.killTweensOf(root);
      const last = prev.current;
      prev.current = { open, wide };
      const to = open && wide ? 240 : 0;
      const finish = () => {
        clearTimeout(limit.current);
        root.style.removeProperty("--motion-width");
        el.hidden = !to;
      };
      if (!wide || !last.wide || last.open === open || reduced) {
        finish();
        return;
      }
      el.hidden = false;
      limit.current = window.setTimeout(() => {
        gsap.killTweensOf(root);
        finish();
      }, 325);
      gsap.fromTo(
        root,
        { "--motion-width": (from || (last.open ? 240 : 0)) + "px" },
        {
          "--motion-width": to + "px",
          duration: 0.3,
          ease: "power2.out",
          overwrite: true,
          onComplete: finish,
        },
      );
    },
    { scope: rail, dependencies: [open, wide, reduced] },
  );
  useLayoutEffect(() => {
    if (wide || !open) return;
    const modal = dialog.current!,
      previous = document.documentElement.style.overflow;
    modal.showModal();
    document.documentElement.style.overflow = "hidden";
    return () => {
      gsap.killTweensOf(modal);
      modal.style.removeProperty("transform");
      modal.style.removeProperty("--shade");
      modal.close();
      document.documentElement.style.overflow = previous;
    };
  }, [wide, open]);
  useGSAP(
    () => {
      if (wide || !open || reduced) return;
      gsap.from(dialog.current, {
        xPercent: -100,
        "--shade": 0,
        duration: 0.28,
        ease: "power2.out",
        clearProps: "transform,--shade",
      });
    },
    {
      dependencies: [wide, open, reduced],
      scope: dialog,
      revertOnUpdate: true,
    },
  );
  function cycle(e: React.KeyboardEvent<HTMLDialogElement>) {
    if (e.key !== "Tab") return;
    const nodes = e.currentTarget.querySelectorAll("button");
    const i = Array.from(nodes).findIndex((n) => n === document.activeElement);
    if (
      i === -1 ||
      (e.shiftKey && i === 0) ||
      (!e.shiftKey && i === nodes.length - 1)
    ) {
      e.preventDefault();
      nodes[e.shiftKey ? nodes.length - 1 : 0].focus();
    }
  }
  const dismiss = () => {
    if (wide || reduced || !dialog.current) return close();
    gsap.to(dialog.current, {
      xPercent: -100,
      "--shade": 0,
      duration: 0.16,
      overwrite: true,
      onComplete: close,
    });
  };
  const menu = (
    <nav aria-label="Ledger sections" id="sections">
      <button type="button" onClick={dismiss} aria-label="Close navigation">
        Navigation <X size={18} />
      </button>
      {(Object.keys(destinations) as Destination[]).map((name) => {
        const Icon = destinations[name];
        return (
          <button
            key={name}
            type="button"
            aria-current={page === name ? "page" : undefined}
            className={page === name ? "active" : ""}
            onClick={() => go(name)}
          >
            <Icon size={18} aria-hidden />
            {name}
            {!!counts[name] && (
              <small aria-label={counts[name] + " outstanding"}>
                {counts[name]}
              </small>
            )}
          </button>
        );
      })}
    </nav>
  );
  return (
    <>
      <div ref={rail} className="rail" inert={!wide || !open}>
        {wide && menu}
      </div>
      {!wide && (
        <dialog
          ref={dialog}
          aria-label="Navigation"
          className="drawer"
          onKeyDown={cycle}
          onCancel={(e) => {
            e.preventDefault();
            dismiss();
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) dismiss();
          }}
        >
          {menu}
        </dialog>
      )}
    </>
  );
}
export function Route({
  name,
  children,
}: {
  name: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null),
    reduced = useContext(Reduced);
  useGSAP(
    () => {
      if (reduced) return;
      gsap.from(ref.current, {
        opacity: 0.25,
        y: 5,
        duration: name === "Editor" ? 0.3 : 0.2,
        clearProps: "opacity,transform",
      });
    },
    { scope: ref, dependencies: [name, reduced], revertOnUpdate: true },
  );
  useGSAP(
    () => {
      const el = ref.current!;
      if (reduced) return;
      const tweens = new Map<Element, gsap.core.Tween>();
      function play(node: Element, params: gsap.TweenVars) {
        tweens.get(node)?.kill();
        tweens.set(
          node,
          gsap.fromTo(node, params, {
            opacity: 1,
            y: 0,
            duration: params.duration,
            clearProps: "opacity,transform",
            onComplete: () => {
              tweens.delete(node);
            },
          }),
        );
      }
      const visit = (node: Element) => {
        if (node.matches("[data-notice]"))
          play(node, { opacity: 0, y: 3, duration: 0.2 });
        if (node.matches("[data-chart]"))
          play(node, { opacity: 0.1, y: 4, duration: 0.6 });
        if (node.matches("progress")) {
          tweens.get(node)?.kill();
          tweens.set(
            node,
            gsap.fromTo(
              node,
              { clipPath: "inset(0 100% 0 0)" },
              {
                clipPath: "inset(0 0% 0 0)",
                duration: 0.35,
                clearProps: "clipPath",
                onComplete: () => {
                  tweens.delete(node);
                },
              },
            ),
          );
        }
        if (node.matches("[data-decision]"))
          play(node, { opacity: 0.2, y: 2, duration: 0.18 });
      };
      const watch = new MutationObserver((rows) => {
        for (const r of rows) {
          if (r.type === "attributes") visit(r.target as Element);
          for (const n of r.addedNodes)
            if (n instanceof Element) {
              visit(n);
              n.querySelectorAll("progress,[data-chart],[data-notice]").forEach(
                visit,
              );
            }
        }
      });
      el.querySelectorAll("progress,[data-chart],[data-notice]").forEach(visit);
      watch.observe(el, {
        childList: true,
        subtree: true,
        attributeFilter: ["data-decision", "value"],
      });
      return () => {
        watch.disconnect();
        tweens.forEach((t) => t.progress(1).kill());
      };
    },
    { scope: ref, dependencies: [reduced], revertOnUpdate: true },
  );
  return (
    <div ref={ref} tabIndex={-1} className="route">
      {children}
    </div>
  );
}
export function Readout({ value }: { value: string | number }) {
  const el = useRef<HTMLSpanElement>(null),
    reduced = useContext(Reduced),
    last = useRef(Number(value));
  useGSAP(
    () => {
      const node = el.current!,
        to = Number(value),
        from = last.current;
      last.current = to;
      if (
        !Number.isFinite(from) ||
        !Number.isFinite(to) ||
        from === to ||
        reduced
      ) {
        node.textContent = String(value);
        return;
      }
      const number = { n: from },
        places = String(value).split(".")[1]?.length || 0;
      gsap.to(number, {
        n: to,
        duration: 0.45,
        ease: "power2.out",
        onUpdate: () => {
          node.textContent = number.n.toFixed(places);
        },
        onComplete: () => {
          node.textContent = String(value);
        },
      });
    },
    { dependencies: [value, reduced], scope: el, revertOnUpdate: true },
  );
  return (
    <>
      <span aria-hidden="true" ref={el}>
        {value}
      </span>
      <span className="sr">{value}</span>
    </>
  );
}
export function Grade({ grade }: { grade: string }) {
  const el = useRef<HTMLSpanElement>(null),
    previous = useRef(grade),
    reduced = useContext(Reduced);
  useGSAP(
    () => {
      const changed = grade !== previous.current;
      previous.current = grade;
      if (changed && !reduced)
        gsap.from(el.current, {
          clipPath: "inset(0% 100% 0% 0%)",
          duration: 0.25,
          clearProps: "clipPath",
        });
    },
    { scope: el, dependencies: [grade, reduced], revertOnUpdate: true },
  );
  return (
    <span ref={el} className={"mark " + (grade === "S" ? "s" : "")}>
      {grade}
    </span>
  );
}
