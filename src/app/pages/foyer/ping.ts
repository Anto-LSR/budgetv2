import { HouseholdService } from '../../services/household.service';
import { ToastService } from '../../ui/toast.service';

// Bouton « Prévenir » : indique clairement si quelqu'un a pu recevoir le message.
export async function ping(household: HouseholdService, toast: ToastService, message: string) {
  let sent = 0;
  const ok = await toast.run(async () => { sent = (await household.ping(message)).sent; });
  if (ok) toast.show(sent ? 'Le foyer est prévenu' : "Personne n'a encore activé les notifications");
}
