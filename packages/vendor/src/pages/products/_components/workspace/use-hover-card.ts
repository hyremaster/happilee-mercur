import { useEffect, useRef, useState } from "react";

/**
 * Open on hover or focus after a short pause, close when the pointer leaves
 * both the trigger and the card, and stay open once clicked ("pinned").
 */
export const useHoverCard = () => {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const show = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(true), 120);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    if (!pinned) timer.current = window.setTimeout(() => setOpen(false), 150);
  };
  const close = () => {
    setPinned(false);
    setOpen(false);
  };
  const toggle = () => {
    if (pinned) close();
    else {
      setPinned(true);
      setOpen(true);
    }
  };
  const keep = () => window.clearTimeout(timer.current);

  return {
    open,
    pinned,
    close,
    rootProps: { open, onOpenChange: (o: boolean) => (o ? setOpen(true) : close()) },
    triggerProps: { onMouseEnter: show, onMouseLeave: hide, onFocus: () => setOpen(true), onBlur: hide, onClick: toggle, "aria-expanded": open },
    contentProps: {
      onMouseEnter: keep,
      onMouseLeave: hide,
      onOpenAutoFocus: (e: Event) => e.preventDefault(),
      onCloseAutoFocus: (e: Event) => e.preventDefault(),
    },
  };
};
