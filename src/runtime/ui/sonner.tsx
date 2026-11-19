// Adapted from shadcn/ui's MIT-licensed sonner registry component; no Next.js theme provider required.
import React from 'react';
import {Toaster as Sonner,toast} from 'sonner';
export function Toaster(){return <Sonner theme="light" position="bottom-right" offset={12} mobileOffset={12} duration={2400} visibleToasts={2} closeButton toastOptions={{classNames:{toast:'group toast bg-popover text-popover-foreground border-border shadow-lg',description:'text-muted-foreground',actionButton:'bg-primary text-primary-foreground',cancelButton:'bg-muted text-muted-foreground'},style:{background:'var(--popover,white)',color:'var(--popover-foreground,#233c34)',borderColor:'var(--border,#dce3dd)',width:'min(356px, calc(100vw - 24px))'}}} style={{width:'min(356px, calc(100vw - 24px))'} as React.CSSProperties}/>}
export {toast};
