import { DeleteIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";

type ConfirmDialogProps = {
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onClose: () => void;
};

// Confirma un borrado. Sustituye a window.confirm, cuyos botones salen en el
// idioma del navegador.
export const ConfirmDialog = ({
  title,
  description,
  confirmLabel = "Eliminar",
  onConfirm,
  onClose,
}: ConfirmDialogProps) => (
  <Modal title={title} description={description} onClose={onClose}>
    {(close) => (
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={close} className="button-secondary">
          Cancelar
        </button>
        <button
          type="button"
          onClick={() => {
            onConfirm();
            close();
          }}
          className="flex items-center gap-2 rounded-full bg-red-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-800"
        >
          <DeleteIcon />
          {confirmLabel}
        </button>
      </div>
    )}
  </Modal>
);
