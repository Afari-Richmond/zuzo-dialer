import { useRef, useState, type FormEvent } from 'react';
import {
  type CreateDeliveryInput,
  type CreateServiceTicketInput,
  deliveriesApi,
  notificationsApi,
  serviceTicketsApi,
} from './api';
import { Btn, ErrorBanner, Field, Input, StatusBadge, Table, useLoad } from './ui';

function toLocalInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function QuickCall() {
  const [phone, setPhone] = useState('');
  const [reason, setReason] = useState('');
  const [calling, setCalling] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  function call() {
    const p = phone.trim();
    if (!p) return;
    setCalling(true);
    setResult(null);
    notificationsApi
      .sendTestCall(p, reason.trim() || 'This is an update regarding your request.')
      .then((res) => {
        if (res.dialed) {
          setResult({ ok: true, text: `Calling ${p} now.` });
          setPhone('');
          setReason('');
        } else {
          setResult({ ok: false, text: `Not called — ${res.reason ?? res.error ?? 'rejected'}.` });
        }
      })
      .catch((err: Error) => setResult({ ok: false, text: err.message }))
      .finally(() => setCalling(false));
  }

  return (
    <div className="card-surface mb-6 p-6">
      <h3 className="mb-1 text-sm font-semibold text-foreground">Call now</h3>
      <p className="mb-3 text-sm text-muted-foreground">
        Skip the record — dial a number right away with a reason, like the instant-call option on
        Campaigns.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-40 flex-1">
          <Field label="Phone">
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0244123456" />
          </Field>
        </div>
        <div className="min-w-56 flex-1">
          <Field label="Reason">
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Your order is ready" />
          </Field>
        </div>
        <Btn type="button" onClick={call} disabled={!phone.trim() || calling}>
          {calling ? 'Calling…' : 'Call now'}
        </Btn>
      </div>
      {result && (
        <p className={`mt-3 text-sm ${result.ok ? 'text-emerald-600' : 'text-destructive'}`}>{result.text}</p>
      )}
    </div>
  );
}

function UploadPanel({
  columns,
  hint,
  onUpload,
  onDone,
}: {
  columns: string;
  hint?: string;
  onUpload: (file: File) => Promise<{ accepted: number; rejected: number }>;
  onDone: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!file) {
      setError('Choose a file.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setMsg(null);
    onUpload(file)
      .then((res) => {
        setMsg(`Added ${res.accepted}, skipped ${res.rejected}.`);
        setFile(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
        onDone();
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setSubmitting(false));
  }

  return (
    <form onSubmit={submit} className="card-surface mb-6 flex flex-wrap items-end gap-3 p-6">
      <div className="min-w-64 flex-1">
        <Field label="File (.xlsx or .csv)">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-muted-foreground file:mr-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-secondary file:px-3.5 file:py-2 file:text-sm file:font-medium file:text-foreground hover:file:bg-border"
          />
          <p className="mt-1.5 text-xs text-muted-foreground">Needs {columns}.{hint ? ` ${hint}` : ''}</p>
        </Field>
      </div>
      <Btn type="submit" disabled={submitting || !file}>
        {submitting ? 'Uploading…' : 'Upload'}
      </Btn>
      {(error || msg) && (
        <div className="w-full">
          <ErrorBanner error={error || msg} />
        </div>
      )}
    </form>
  );
}

export function ServiceTicketsPage() {
  const { data: tickets, error, reload } = useLoad(
    () => serviceTicketsApi.list(),
    'service-tickets',
    15_000,
  );
  const [mode, setMode] = useState<'one' | 'file'>('one');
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
      <QuickCall />
      <div className="mb-4 flex gap-1 rounded-full bg-secondary p-1">
        <button
          type="button"
          onClick={() => setMode('one')}
          className={`flex-1 cursor-pointer rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
            mode === 'one' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'
          }`}
        >
          Add one
        </button>
        <button
          type="button"
          onClick={() => setMode('file')}
          className={`flex-1 cursor-pointer rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
            mode === 'file' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'
          }`}
        >
          Upload file
        </button>
      </div>
      {mode === 'one' ? (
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
          <div className="w-full">
            <ErrorBanner error={formError} />
          </div>
        </form>
      ) : (
        <UploadPanel
          columns="branch, ticket number, phone, and estimated service time columns"
          hint="Optional columns: queue, name, reason, alert lead minutes."
          onUpload={(file) => serviceTicketsApi.upload(file)}
          onDone={reload}
        />
      )}
      <ErrorBanner error={error} />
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
  const [mode, setMode] = useState<'one' | 'file'>('one');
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
      <QuickCall />
      <div className="mb-4 flex gap-1 rounded-full bg-secondary p-1">
        <button
          type="button"
          onClick={() => setMode('one')}
          className={`flex-1 cursor-pointer rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
            mode === 'one' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'
          }`}
        >
          Add one
        </button>
        <button
          type="button"
          onClick={() => setMode('file')}
          className={`flex-1 cursor-pointer rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
            mode === 'file' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'
          }`}
        >
          Upload file
        </button>
      </div>
      {mode === 'one' ? (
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
          <div className="w-full">
            <ErrorBanner error={formError} />
          </div>
        </form>
      ) : (
        <UploadPanel
          columns="order reference and phone columns"
          hint="Optional columns: name, destination, courier, eta."
          onUpload={(file) => deliveriesApi.upload(file)}
          onDone={reload}
        />
      )}
      <ErrorBanner error={error} />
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
