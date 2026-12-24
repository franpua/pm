import type { ReactNode } from "react";

// Iconos decorativos: el nombre accesible lo pone el botón que los contiene.
const strokeIcon = (paths: ReactNode) => {
  const Icon = () => (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths}
    </svg>
  );
  return Icon;
};

export const EditIcon = strokeIcon(
  <>
    <path d="M4 20h4L19 9l-4-4L4 16v4Z" />
    <path d="m13 7 4 4" />
  </>
);

export const DeleteIcon = strokeIcon(
  <>
    <path d="M4 7h16M9 7V4h6v3" />
    <path d="m6 7 1 13h10l1-13" />
    <path d="M10 11v5M14 11v5" />
  </>
);

export const AddIcon = strokeIcon(<path d="M12 5v14M5 12h14" />);

export const CloseIcon = strokeIcon(<path d="M6 6l12 12M18 6 6 18" />);

export const LogoutIcon = strokeIcon(
  <>
    <path d="M10 4H5v16h5" />
    <path d="M10 12h10M16 8l4 4-4 4" />
  </>
);

export const SendIcon = strokeIcon(
  <path d="M4 12 20 4l-5 16-3.5-6.5L4 12ZM11.5 13.5 20 4" />
);

export const CommentIcon = strokeIcon(
  <path d="M4 5h16v11H11l-5 4v-4H4V5Z" />
);

export const UpIcon = strokeIcon(<path d="M12 19V5M6 11l6-6 6 6" />);

export const DownIcon = strokeIcon(<path d="M12 5v14M6 13l6 6 6-6" />);

export const GripIcon = () => (
  <svg
    aria-hidden="true"
    viewBox="0 0 16 16"
    className="h-4 w-4 shrink-0"
    fill="currentColor"
  >
    <circle cx="5.5" cy="3.5" r="1.25" />
    <circle cx="10.5" cy="3.5" r="1.25" />
    <circle cx="5.5" cy="8" r="1.25" />
    <circle cx="10.5" cy="8" r="1.25" />
    <circle cx="5.5" cy="12.5" r="1.25" />
    <circle cx="10.5" cy="12.5" r="1.25" />
  </svg>
);
