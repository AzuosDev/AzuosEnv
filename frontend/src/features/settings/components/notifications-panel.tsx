import { DevicePushCard } from './device-push-card';
import { NotificationsMatrix } from './notifications-matrix';
import { WhatsappAlertsCard } from './whatsapp-alerts-card';

/**
 * Aba de notificações: o que notifica (matriz), onde recebe (dispositivo) e o
 * WhatsApp pessoal que recebe os avisos da equipe.
 */
export function NotificationsPanel() {
  return (
    <div className="flex flex-col gap-4">
      <NotificationsMatrix />
      <DevicePushCard />
      <WhatsappAlertsCard />
    </div>
  );
}
