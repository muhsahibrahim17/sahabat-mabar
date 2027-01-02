let bodyLockCount = 0;
let fullLockCount = 0;

export function lockScroll(includeHtml = false): () => void {
  if (typeof document === 'undefined') return () => undefined;

  bodyLockCount += 1;
  if (bodyLockCount === 1) {
    document.body.style.overflow = 'hidden';
  }

  if (includeHtml) {
    fullLockCount += 1;
    if (fullLockCount === 1) {
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overscrollBehavior = 'none';
      document.documentElement.style.overscrollBehavior = 'none';
    }
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;

    if (includeHtml) {
      fullLockCount = Math.max(0, fullLockCount - 1);
      if (fullLockCount === 0) {
        document.documentElement.style.overflow = '';
        document.body.style.overscrollBehavior = '';
        document.documentElement.style.overscrollBehavior = '';
      }
    }

    bodyLockCount = Math.max(0, bodyLockCount - 1);
    if (bodyLockCount === 0) {
      document.body.style.overflow = '';
    }
  };
}