import { useState, type FormEvent } from 'react';
import {
  type CreateDeliveryInput,
  type CreateServiceTicketInput,
  deliveriesApi,
  serviceTicketsApi,
} from './api';
import { Btn, ErrorBanner, Field, Input, StatusBadge, Table, useLoad } from './ui';

function toLocalInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ServiceTicketsPage() {
  const { data: tickets, error, reload } = useLoad(
    () => serviceTicketsApi.list(),
    'service-tickets',
    15_000,
  );
  const [branchName, setBranchName] = useState('');
  const [queueName, setQueueName] = useState('');
  const [ticketNumber, setTicketNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [fullName, setFullName] = useState('');
  const [reason, setReason] = useState('');
  const [estimatedServiceTime, setEstimatedServiceTime] = useState(() =>
    toLocalInputValue(new Date(Date.now() + 15 * 60_000)),
  );
  const [alertLeadMinutes, setAlertLeadMinutes] = useState('10');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function submit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    const dto: CreateServiceTicketInput = {
      branchName: branchName.trim(),
      queueName: queueName.trim() || undefined,
      ticketNumber: ticketNumber.trim(),
      phone: phone.trim(),
      fullName: fullName.trim() || undefined,
      reason: reason.trim() || undefined,
      estimatedServiceTime: new Date(estimatedServiceTime).toISOString(),
      alertLeadMinutes: Number(alertLeadMinutes) || 10,
    };
    serviceTicketsApi
      .create(dto)
      .then(() => {
        setBranchName('');
        setQueueName('');
        setTicketNumber('');
        setPhone('');
        setFullName('');
        setReason('');
        reload();
      })
      .catch((err: Error) => setFormError(err.message))
      .finally(() => setSubmitting(false));
  }

  return (
    <div className="max-w-4xl">
      <p className="mb-4 text-sm text-muted-foreground">
        Issue a queue ticket with an estimated service time — the customer gets called
        automatically once their turn is a few minutes away.
      </p>
      <form onSubmit={submit} className="card-surface mb-6 flex flex-wrap items-end gap-3 p-6">
        <div className="min-w-40 flex-1">
          <Field label="Branch">
            <Input value={branchName} onChange={(e) => setBranchName(e.target.value)} required />
          </Field>
        </div>
        <div className="min-w-32 flex-1">
          <Field label="Queue (optional)">
            <Input value={queueName} onChange={(e) => setQueueName(e.target.value)} placeholder="General" />
          </Field>
        </div>
        <div className="min-w-28 flex-1">
          <Field label="Ticket #">
            <Input value={ticketNumber} onChange={(e) => setTicketNumber(e.target.value)} required />
          </Field>
        </div>
        <div className="min-w-40 flex-1">
          <Field label="Phone">
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} required />
          </Field>
        </div>
        <div className="min-w-40 flex-1">
          <Field label="Name (optional)">
            <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </Field>
        </div>
        <div className="min-w-56 flex-1">
          <Field label="Reason (optional)">
            <Input value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </div>
        <div className="min-w-56 flex-1">
          <Field label="Estimated service time">
            <Input
              type="datetime-local"
              value={estimatedServiceTime}
              onChange={(e) => setEstimatedServiceTime(e.target.value)}
              required
            />
          </Field>
        </div>
        <div className="w-36">
          <Field label="Alert lead (min)">
            <Input
              type="number"
              min={1}
              max={120}
              value={alertLeadMinutes}
              onChange={(e) => setAlertLeadMinutes(e.target.value)}
            />
          </Field>
        </div>
        <Btn type="submit" disabled={submitting}>
          {submitting ? 'Issuing…' : 'Issue ticket'}
        </Btn>
      </form>
      <ErrorBanner error={formError || error} />
      <Table headers={['Ticket', 'Branch / queue', 'Customer', 'Service time', 'Lead', 'Status', '']}>
        {(tickets ?? []).map((t) => (
          <tr key={t.id} className="border-t border-border">
            <td className="px-5 py-3 font-medium text-foreground">{t.ticketNumber}</td>
            <td className="px-5 py-3 text-muted-foreground">
              {t.branchName} · {t.queueName}
            </td>
            <td className="px-5 py-3 text-muted-foreground">{t.fullName || t.phone}</td>
            <td className="px-5 py-3 text-muted-foreground">
              {new Date(t.estimatedServiceTime).toLocaleString()}
            </td>
            <td className="px-5 py-3 text-muted-foreground">{t.alertLeadMinutes}m</td>
            <td className="px-5 py-3">
              <StatusBadge status={t.status} />
            </td>
            <td className="px-5 py-3 text-right">
              {t.status === 'waiting' && (
                <Btn kind="ghost" onClick={() => serviceTicketsApi.cancel(t.id).then(reload)}>
                  Cancel
                </Btn>
              )}
            </td>
          </tr>
        ))}
        {tickets && tickets.length === 0 && (
          <tr>
            <td colSpan={7} className="px-5 py-8 text-center text-sm text-muted-foreground">
              No queue tickets yet.
            </td>
          </tr>
        )}
      </Table>
    </div>
  );
}

export function DeliveriesPage() {
  const { data: deliveries, error, reload } = useLoad(() => deliveriesApi.list(), 'deliveries', 15_000);
  const [orderRef, setOrderRef] = useState('');
  const [phone, setPhone] = useState('');
  const [fullName, setFullName] = useState('');
  const [destinationAddress, setDestinationAddress] = useState('');
  const [courierName, setCourierName] = useState('');
  const [etaMinutes, setEtaMinutes] = useState('15');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function submit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    const dto: CreateDeliveryInput = {
      orderRef: orderRef.trim(),
      phone: phone.trim(),
      fullName: fullName.trim() || undefined,
      destinationAddress: destinationAddress.trim() || undefined,
      courierName: courierName.trim() || undefined,
      etaMinutes: Number(etaMinutes) || undefined,
    };
    deliveriesApi
      .create(dto)
      .then(() => {
        setOrderRef('');
        setPhone('');
        setFullName('');
        setDestinationAddress('');
        setCourierName('');
        reload();
      })
      .catch((err: Error) => setFormError(err.message))
      .finally(() => setSubmitting(false));
  }

  return (
    <div className="max-w-4xl">
      <p className="mb-4 text-sm text-muted-foreground">
        Track a delivery, then trigger an instant "rider is near" call the moment it's close.
      </p>
      <form onSubmit={submit} className="card-surface mb-6 flex flex-wrap items-end gap-3 p-6">
        <div className="min-w-32 flex-1">
          <Field label="Order ref">
            <Input value={orderRef} onChange={(e) => setOrderRef(e.target.value)} required />
          </Field>
        </div>
        <div className="min-w-40 flex-1">
          <Field label="Phone">
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} required />
          </Field>
        </div>
        <div className="min-w-40 flex-1">
          <Field label="Name (optional)">
            <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </Field>
        </div>
        <div className="min-w-56 flex-1">
          <Field label="Destination (optional)">
            <Input value={destinationAddress} onChange={(e) => setDestinationAddress(e.target.value)} />
          </Field>
        </div>
        <div className="min-w-40 flex-1">
          <Field label="Courier (optional)">
            <Input value={courierName} onChange={(e) => setCourierName(e.target.value)} />
          </Field>
        </div>
        <div className="w-32">
          <Field label="ETA (min)">
            <Input
              type="number"
              min={1}
              max={240}
              value={etaMinutes}
              onChange={(e) => setEtaMinutes(e.target.value)}
            />
          </Field>
        </div>
        <Btn type="submit" disabled={submitting}>
          {submitting ? 'Adding…' : 'Track delivery'}
        </Btn>
      </form>
      <ErrorBanner error={formError || error} />
      <Table headers={['Order', 'Customer', 'Courier', 'ETA', 'Status', '']}>
        {(deliveries ?? []).map((d) => (
          <tr key={d.id} className="border-t border-border">
            <td className="px-5 py-3 font-medium text-foreground">{d.orderRef}</td>
            <td className="px-5 py-3 text-muted-foreground">{d.fullName || d.phone}</td>
            <td className="px-5 py-3 text-muted-foreground">{d.courierName || '—'}</td>
            <td className="px-5 py-3 text-muted-foreground">
              {d.etaMinutes ? `${d.etaMinutes}m` : '—'}
            </td>
            <td className="px-5 py-3">
              <StatusBadge status={d.status} />
            </td>
            <td className="px-5 py-3 text-right">
              {d.status === 'in_transit' && (
                <Btn kind="ghost" onClick={() => deliveriesApi.markNear(d.id).then(reload)}>
                  Rider is near
                </Btn>
              )}
              {d.status === 'near' && (
                <Btn kind="ghost" onClick={() => deliveriesApi.markDelivered(d.id).then(reload)}>
                  Mark delivered
                </Btn>
              )}
            </td>
          </tr>
        ))}
        {deliveries && deliveries.length === 0 && (
          <tr>
            <td colSpan={6} className="px-5 py-8 text-center text-sm text-muted-foreground">
              No deliveries tracked yet.
            </td>
          </tr>
        )}
      </Table>
    </div>
  );
}
