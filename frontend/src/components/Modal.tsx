import { useEffect, useId, useState, type ReactNode } from "react";

type ModalProps = {
  title: string;
  description?: string;
  onClose: () => void;
  // Recibe la función que cierra el diálogo y devuelve el foco a quien lo abrió.
  children: (close: () => void) => ReactNode;
};

export const Modal = ({ title, description, onClose, children }: ModalProps) => {
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null);
  const id = useId();

  useEffect(() => {
    dialog?.showModal();
  }, [dialog]);

  return (
    <dialog
      ref={setDialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-description` : undefined}
      onClose={onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-6 text-[var(--navy-dark)] shadow-[var(--shadow)] backdrop:bg-[var(--navy-dark)]/40"
    >
      <h2 id={`${id}-title`} className="font-display text-lg font-semibold">
        {title}
      </h2>
      {description && (
        <p
          id={`${id}-description`}
          className="mt-2 text-sm leading-6 break-words text-[var(--gray-text)]"
        >
          {description}
        </p>
      )}
      {children(() => dialog?.close())}
    </dialog>
  );
};
