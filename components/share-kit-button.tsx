"use client";

import { Share2 } from "lucide-react";
import { Button, IconButton, toast } from "@/components/wmds";
import {
  TOAST_KIT_COPIED_DESCRIPTION,
  TOAST_KIT_COPIED_TITLE,
  TOAST_KIT_COPY_FAILED_DESCRIPTION,
  TOAST_KIT_COPY_FAILED_TITLE,
} from "@/lib/copy";
import { kitPath } from "@/lib/kit";

type ShareKitButtonProps = {
  handle: string;
  onCopyFailed?: (url: string) => void;
  role?: "primary" | "secondary";
  size?: "sm" | "md" | "lg";
  /** Phone owner bar: an lg IconButton named "Share kit". */
  iconOnly?: boolean;
};

/** Copy `/k/{handle}` — toast title + description. Owner PitchKit + account menu. */
export async function copyKitLink(handle: string, onCopyFailed?: (url: string) => void) {
  const url = `${window.location.origin}${kitPath(handle)}`;
  try {
    await navigator.clipboard.writeText(url);
    toast.add({
      title: TOAST_KIT_COPIED_TITLE,
      description: TOAST_KIT_COPIED_DESCRIPTION,
    });
  } catch {
    toast.add({
      title: TOAST_KIT_COPY_FAILED_TITLE,
      description: TOAST_KIT_COPY_FAILED_DESCRIPTION,
    });
    onCopyFailed?.(url);
  }
}

export function ShareKitButton({ handle, onCopyFailed, role = "secondary", size = "sm", iconOnly = false }: ShareKitButtonProps) {
  if (iconOnly) {
    return (
      <IconButton
        size="lg"
        icon={<Share2 />}
        aria-label="Share kit"
        onClick={() => {
          void copyKitLink(handle, onCopyFailed);
        }}
      />
    );
  }
  return (
    <Button
      role={role}
      size={size}
      icon={<Share2 />}
      onClick={() => {
        void copyKitLink(handle, onCopyFailed);
      }}
    >
      Share kit
    </Button>
  );
}
