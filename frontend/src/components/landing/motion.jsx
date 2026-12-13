import { useEffect, useRef, useState } from "react";

export const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// Fades content up when it scrolls into view. Without JS, IntersectionObserver or with reduced motion, content is simply visible.
export const Reveal = ({ as: Tag = "div", delay = 0, className = "", children, ...rest }) => {
  const ref = useRef(null);
  const [state, setState] = useState(undefined);
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion() || !("IntersectionObserver" in window)) return undefined;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.9) return undefined;
    setState("pending");
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        setState("in");
        io.disconnect();
      }
    }, { rootMargin: "0px 0px -8% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <Tag ref={ref} data-reveal={state} style={{ "--reveal-delay": `${delay}ms` }} className={className} {...rest}>{children}</Tag>;
};

export const img = (name, w) => `${process.env.PUBLIC_URL}/img/${name}-${w}.webp`;
