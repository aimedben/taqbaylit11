import React from 'react';
import { AlertCircle, CheckCircle2, Loader2, PowerOff, Radio, Unplug } from 'lucide-react';
import type { ModelStatus } from '../shared/models';

interface StatusLabelProps {
  status: ModelStatus;
  demoPreviewAvailable?: boolean;
  compact?: boolean;
}

export const StatusLabel: React.FC<StatusLabelProps> = ({
  status,
  demoPreviewAvailable = false,
  compact = false,
}) => {
  if (status === 'disponible') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#188C71] dark:text-[#35C5A4] whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>Disponible</span>
      </span>
    );
  }

  if (status === 'chargement') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5425CE] dark:text-[#8059F5] whitespace-nowrap">
        <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
        <span>Chargement</span>
      </span>
    );
  }

  if (status === 'erreur') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400 whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>Erreur</span>
      </span>
    );
  }

  if (status === 'desactive') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
        <PowerOff className="w-3.5 h-3.5 shrink-0" />
        <span>Désactivé</span>
      </span>
    );
  }

  if (demoPreviewAvailable) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B86314] dark:text-[#FFA34B] whitespace-nowrap">
        <Radio className="w-3.5 h-3.5 shrink-0" />
        <span>{compact ? 'Non connecté · Démo' : 'Non connecté (Aperçu démo)'}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
      <Unplug className="w-3.5 h-3.5 shrink-0" />
      <span>Non connecté</span>
    </span>
  );
};
