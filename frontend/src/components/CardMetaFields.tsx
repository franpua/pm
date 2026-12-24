import { useState } from "react";
import {
  MAX_LABELS,
  MAX_LABEL_LENGTH,
  parseLabels,
  priorityLabels,
  type CardInput,
  type Member,
  type Priority,
} from "@/lib/kanban";

type CardMetaFieldsProps = {
  // Completa las etiquetas: "de la nueva tarjeta", "de <título>".
  labelSuffix: string;
  value: CardInput;
  members: Member[];
  onChange: (value: CardInput) => void;
};

const fieldClass =
  "mt-1 block w-full min-w-0 rounded-lg border border-[var(--stroke)] bg-white px-2 py-1.5 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]";

type LabelsFieldProps = {
  label: string;
  value: string[];
  onChange: (labels: string[]) => void;
};

const LabelsField = ({ label, value, onChange }: LabelsFieldProps) => {
  // El texto se conserva tal como se escribe, con sus comas y espacios.
  const [text, setText] = useState(value.join(", "));
  return (
    <input
      value={text}
      onChange={(event) => {
        const labels = parseLabels(event.target.value);
        event.target.setCustomValidity(
          labels.length > MAX_LABELS ||
            labels.some(({ length }) => length > MAX_LABEL_LENGTH)
            ? `Usa como máximo ${MAX_LABELS} etiquetas de hasta ${MAX_LABEL_LENGTH} caracteres.`
            : ""
        );
        setText(event.target.value);
        onChange(labels);
      }}
      aria-label={label}
      placeholder="Separadas por comas"
      className={fieldClass}
    />
  );
};

export const CardMetaFields = ({
  labelSuffix,
  value,
  members,
  onChange,
}: CardMetaFieldsProps) => (
  <div className="space-y-2 text-xs text-[var(--gray-text)]">
    <label className="block">
      Prioridad
      <select
        value={value.priority}
        onChange={(event) =>
          onChange({ ...value, priority: event.target.value as Priority })
        }
        aria-label={`Prioridad ${labelSuffix}`}
        className={fieldClass}
      >
        {Object.entries(priorityLabels).map(([priority, label]) => (
          <option key={priority} value={priority}>
            {label}
          </option>
        ))}
      </select>
    </label>
    <label className="block">
      Fecha límite
      <input
        type="date"
        value={value.due_date ?? ""}
        onChange={(event) =>
          onChange({ ...value, due_date: event.target.value || null })
        }
        aria-label={`Fecha límite ${labelSuffix}`}
        className={fieldClass}
      />
    </label>
    <label className="block">
      Etiquetas
      <LabelsField
        label={`Etiquetas ${labelSuffix}`}
        value={value.labels}
        onChange={(labels) => onChange({ ...value, labels })}
      />
    </label>
    {/* En un tablero sin compartir no hay a quién asignar. */}
    {members.length > 1 && (
      <label className="block">
        Responsable
        <select
          value={value.assignee_id ?? ""}
          onChange={(event) =>
            onChange({ ...value, assignee_id: event.target.value || null })
          }
          aria-label={`Responsable ${labelSuffix}`}
          className={fieldClass}
        >
          <option value="">Sin asignar</option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.username}
            </option>
          ))}
        </select>
      </label>
    )}
  </div>
);
