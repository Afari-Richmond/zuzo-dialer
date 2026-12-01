import { Eye, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  type ConversationTranscript,
  type CreateDeliveryInput,
  type CreateServiceTicketInput,
  type Delivery,
  type ServiceTicket,
  deliveriesApi,
  notificationsApi,
  serviceTicketsApi,
} from './api';
import { Modal } from './pages';
import { Btn, ErrorBanner, Field, Input, StatusBadge, Table, useLoad } from './ui';

function toLocalInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Fetches a fresh preview 300ms after the inputs settle, so typing doesn't
 * fire a request per keystroke. Returns the exact string the real call
 * would speak — the same template function runs on both the real
 * scheduled/triggered call and this preview. */
function useMessagePreview<T>(fields: T, fetchPreview: (fields: T) => Promise<string>) {
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchPreview(fields)
        .then((msg) => {
          if (!cancelled) {
            setMessage(msg);
            setError(null);
          }
        })
        .catch((err: Error) => {
          if (!cancelled) setError(err.message);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(fields)]);
  return { message, error };
}

function TestCallButton({ phone, setPhone, message }: { phone: string; setPhone: (v: string) => void; message: string }) {
  const [calling, setCalling] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  function call() {
    const p = phone.trim();
    if (!p || !message) return;
    setCalling(true);
    setResult(null);
    notificationsApi
      .sendTestCall(p, message)
      .then((res) => {
        setResult(
          res.dialed
            ? { ok: true, text: `Calling ${p} now — it will say exactly the preview above.` }
            : { ok: false, text: `Not called — ${res.reason ?? res.error ?? 'rejected'}.` },
        );
      })
      .catch((err: Error) => setResult({ ok: false, text: err.message }))
      .finally(() => setCalling(false));
  }

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="min-w-40 flex-1">
        <Field label="Phone to test with">
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0244123456" />
        </Field>
      </div>
      <Btn type="button" onClick={call} disabled={!phone.trim() || !message || calling}>
        {calling ? 'Calling…' : 'Place test call'}
      </Btn>
      {result && (
        <p className={`w-full text-sm ${result.ok ? 'text-emerald-600' : 'text-destructive'}`}>{result.text}</p>
      )}
    </div>
  );
}

function MessagePreview({ message, error }: { message: string; error: string | null }) {
  return (
    <div className="mb-4 rounded-xl border border-dashed border-border bg-secondary/40 p-4">
      <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Exactly what the call will say
      </p>
      {error ? (
        <ErrorBanner error={error} />
      ) : (
        <p className="text-sm text-foreground">{message || '—'}</p>
      )}
    </div>
  );
}

/** A round icon-only button — same "view details" affordance already used
 * on the outreach Call attempts list (pages.tsx's ReportCallRow). */
function ViewButton({ onClick, title = 'View call details' }: { onClick: () => void; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-input bg-card text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
    >
      <Eye className="size-3.5" />
    </button>
  );
}

/** Opens on the eye button and loads the live transcript of a notification
 * call already placed — same data CallDetailPanel shows for outreach
 * campaign calls, reached here by our own callId instead of LiveHub's
 * conversationId. */
function NotificationCallDetailModal({
  callId,
  title,
  subtitle,
  onClose,
}: {
  callId: string;
  title: string;
  subtitle?: string;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<ConversationTranscript | null>(null);

  useEffect(() => {
    let cancelled = false;
    notificationsApi
      .callTranscript(callId)
      .then((t) => {
        if (!cancelled) setTranscript(t);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [callId]);

  return (
    <Modal onClose={onClose}>
      <div className="flex items-start justify-between gap-3 border-b border-border p-6">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Call detail</p>
          <h3 className="text-lg font-bold text-foreground">{title}</h3>
          {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close"
          className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="p-6">
        {loading && <p className="text-sm text-muted-foreground">Loading…</p>}
        <ErrorBanner error={error} />
        {transcript &&
          (transcript.history.length === 0 ? (
            <p className="text-sm text-muted-foreground">No transcript entries for this call.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {transcript.history
                .filter((h) => h.message && h.fromName !== 'start' && h.type === 'message')
                .map((h, i) => (
                  <div key={i} className="text-sm">
                    <span className="font-medium text-foreground">{h.fromName || 'System'}</span>
                    <p className="whitespace-pre-wrap text-muted-foreground">{h.message}</p>
                  </div>
                ))}
            </div>
          ))}
      </div>
    </Modal>
  );
}

function TicketMessageTester() {
  const [fullName, setFullName] = useState('');
  const [ticketNumber, setTicketNumber] = useState('');
  const [counterLabel, setCounterLabel] = useState('');
  const [leadMinutes, setLeadMinutes] = useState('2');
  const [reason, setReason] = useState('');
  const [phone, setPhone] = useState('');

  const { message, error } = useMessagePreview(
    { fullName, ticketNumber, counterLabel, leadMinutes: Number(leadMinutes) || 0, reason },
    (fields) => serviceTicketsApi.previewMessage(fields),
  );

  return (
    <div className="card-surface mb-6 p-6">
      <h3 className="mb-1 text-sm font-semibold text-foreground">Test the notification message</h3>
      <p className="mb-3 text-sm text-muted-foreground">
        Fill in exactly what the call should say, then place a real test call to hear it.
      </p>
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="min-w-40 flex-1">
          <Field label="Name (optional)">
            <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Kwame" />
          </Field>
        </div>
        <div className="min-w-32 flex-1">
          <Field label="Ticket #">
            <Input value={ticketNumber} onChange={(e) => setTicketNumber(e.target.value)} placeholder="T-104" />
          </Field>
        </div>
        <div className="min-w-32 flex-1">
          <Field label="Counter / teller">
            <Input value={counterLabel} onChange={(e) => setCounterLabel(e.target.value)} placeholder="Teller 3" />
          </Field>
        </div>
        <div className="w-32">
          <Field label="Minutes">
            <Input type="number" min={0} value={leadMinutes} onChange={(e) => setLeadMinutes(e.target.value)} />
          </Field>
        </div>
        <div className="min-w-48 flex-1">
          <Field label="Reason (optional)">
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. your loan application" />
          </Field>
        </div>
      </div>
      <MessagePreview message={message} error={error} />
      <TestCallButton phone={phone} setPhone={setPhone} message={message} />
    </div>
  );
}

function DeliveryMessageTester() {
  const [fullName, setFullName] = useState('');
  const [orderRef, setOrderRef] = useState('');
  const [courierName, setCourierName] = useState('');
  const [etaMinutes, setEtaMinutes] = useState('5');
  const [phone, setPhone] = useState('');

  const { message, error } = useMessagePreview(
    { fullName, orderRef, courierName, etaMinutes: Number(etaMinutes) || 0 },
    (fields) => deliveriesApi.previewMessage(fields),
  );

  return (
    <div className="card-surface mb-6 p-6">
      <h3 className="mb-1 text-sm font-semibold text-foreground">Test the notification message</h3>
      <p className="mb-3 text-sm text-muted-foreground">
        Fill in exactly what the call should say, then place a real test call to hear it.
      </p>
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="min-w-40 flex-1">
          <Field label="Name (optional)">
            <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Ama" />
          </Field>
        </div>
        <div className="min-w-32 flex-1">
          <Field label="Order ref">
            <Input value={orderRef} onChange={(e) => setOrderRef(e.target.value)} placeholder="ORD-204" />
          </Field>
        </div>
        <div className="min-w-32 flex-1">
          <Field label="Courier (optional)">
            <Input value={courierName} onChange={(e) => setCourierName(e.target.value)} placeholder="Kofi" />
          </Field>
        </div>
        <div className="w-32">
          <Field label="ETA (min)">
            <Input type="number" min={0} value={etaMinutes} onChange={(e) => setEtaMinutes(e.target.value)} />
          </Field>
        </div>
      </div>
      <MessagePreview message={message} error={error} />
      <TestCallButton phone={phone} setPhone={setPhone} message={message} />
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
  const [counterLabel, setCounterLabel] = useState('');
  const [phone, setPhone] = useState('');
  const [fullName, setFullName] = useState('');
  const [reason, setReason] = useState('');
  const [estimatedServiceTime, setEstimatedServiceTime] = useState(() =>
    toLocalInputValue(new Date(Date.now() + 15 * 60_000)),
  );
  const [alertLeadMinutes, setAlertLeadMinutes] = useState('10');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [viewingTicket, setViewingTicket] = useState<ServiceTicket | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    const dto: CreateServiceTicketInput = {
      branchName: branchName.trim(),
      queueName: queueName.trim() || undefined,
      ticketNumber: ticketNumber.trim(),
      counterLabel: counterLabel.trim() || undefined,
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
        setCounterLabel('');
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
      <TicketMessageTester />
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
          <div className="min-w-32 flex-1">
            <Field label="Counter / teller (optional)">
              <Input value={counterLabel} onChange={(e) => setCounterLabel(e.target.value)} placeholder="Teller 3" />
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
          hint="Optional columns: queue, counter, name, reason, alert lead minutes."
          onUpload={(file) => serviceTicketsApi.upload(file)}
          onDone={reload}
        />
      )}
      <ErrorBanner error={error} />
      <Table headers={['Ticket', 'Branch / queue', 'Counter', 'Customer', 'Service time', 'Lead', 'Status', '']}>
        {(tickets ?? []).map((t) => (
          <tr key={t.id} className="border-t border-border">
            <td className="px-5 py-3 font-medium text-foreground">{t.ticketNumber}</td>
            <td className="px-5 py-3 text-muted-foreground">
              {t.branchName} · {t.queueName}
            </td>
            <td className="px-5 py-3 text-muted-foreground">{t.counterLabel || '—'}</td>
            <td className="px-5 py-3 text-muted-foreground">{t.fullName || t.phone}</td>
            <td className="px-5 py-3 text-muted-foreground">
              {new Date(t.estimatedServiceTime).toLocaleString()}
            </td>
            <td className="px-5 py-3 text-muted-foreground">{t.alertLeadMinutes}m</td>
            <td className="px-5 py-3">
              <StatusBadge status={t.status} />
            </td>
            <td className="px-5 py-3 text-right">
              <div className="flex items-center justify-end gap-2">
                {t.status === 'waiting' && (
                  <Btn kind="ghost" onClick={() => serviceTicketsApi.cancel(t.id).then(reload)}>
                    Cancel
                  </Btn>
                )}
                {t.callId && <ViewButton onClick={() => setViewingTicket(t)} />}
              </div>
            </td>
          </tr>
        ))}
        {tickets && tickets.length === 0 && (
          <tr>
            <td colSpan={8} className="px-5 py-8 text-center text-sm text-muted-foreground">
              No queue tickets yet.
            </td>
          </tr>
        )}
      </Table>
      {viewingTicket?.callId && (
        <NotificationCallDetailModal
          callId={viewingTicket.callId}
          title={viewingTicket.fullName || viewingTicket.phone}
          subtitle={`Ticket ${viewingTicket.ticketNumber} · ${viewingTicket.counterLabel || 'the counter'}`}
          onClose={() => setViewingTicket(null)}
        />
      )}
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
  const [estimatedArrivalTime, setEstimatedArrivalTime] = useState('');
  const [alertLeadMinutes, setAlertLeadMinutes] = useState('10');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [viewingDelivery, setViewingDelivery] = useState<Delivery | null>(null);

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
      estimatedArrivalTime: estimatedArrivalTime ? new Date(estimatedArrivalTime).toISOString() : undefined,
      alertLeadMinutes: Number(alertLeadMinutes) || undefined,
    };
    deliveriesApi
      .create(dto)
      .then(() => {
        setOrderRef('');
        setPhone('');
        setFullName('');
        setDestinationAddress('');
        setCourierName('');
        setEstimatedArrivalTime('');
        reload();
      })
      .catch((err: Error) => setFormError(err.message))
      .finally(() => setSubmitting(false));
  }

  return (
    <div className="max-w-4xl">
      <p className="mb-4 text-sm text-muted-foreground">
        Track a delivery — set an estimated arrival time and the customer gets called
        automatically once it's a few minutes away, or trigger "Rider is near" manually at any time.
      </p>
      <DeliveryMessageTester />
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
          <div className="min-w-56 flex-1">
            <Field label="Estimated arrival time (optional)">
              <Input
                type="datetime-local"
                value={estimatedArrivalTime}
                onChange={(e) => setEstimatedArrivalTime(e.target.value)}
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
          <p className="w-full text-xs text-muted-foreground">
            Set an arrival time to have the call go out automatically — otherwise ETA (min) is only
            used when you trigger "Rider is near" yourself.
          </p>
          <div className="w-full">
            <ErrorBanner error={formError} />
          </div>
        </form>
      ) : (
        <UploadPanel
          columns="order reference and phone columns"
          hint="Optional columns: name, destination, courier, eta, estimated arrival time, alert lead minutes."
          onUpload={(file) => deliveriesApi.upload(file)}
          onDone={reload}
        />
      )}
      <ErrorBanner error={error} />
      <Table headers={['Order', 'Customer', 'Courier', 'Arrival time', 'ETA', 'Status', '']}>
        {(deliveries ?? []).map((d) => (
          <tr key={d.id} className="border-t border-border">
            <td className="px-5 py-3 font-medium text-foreground">{d.orderRef}</td>
            <td className="px-5 py-3 text-muted-foreground">{d.fullName || d.phone}</td>
            <td className="px-5 py-3 text-muted-foreground">{d.courierName || '—'}</td>
            <td className="px-5 py-3 text-muted-foreground">
              {d.estimatedArrivalTime ? new Date(d.estimatedArrivalTime).toLocaleString() : '—'}
            </td>
            <td className="px-5 py-3 text-muted-foreground">
              {d.etaMinutes ? `${d.etaMinutes}m` : '—'}
            </td>
            <td className="px-5 py-3">
              <StatusBadge status={d.status} />
            </td>
            <td className="px-5 py-3 text-right">
              <div className="flex items-center justify-end gap-2">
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
                {d.callId && <ViewButton onClick={() => setViewingDelivery(d)} />}
              </div>
            </td>
          </tr>
        ))}
        {deliveries && deliveries.length === 0 && (
          <tr>
            <td colSpan={7} className="px-5 py-8 text-center text-sm text-muted-foreground">
              No deliveries tracked yet.
            </td>
          </tr>
        )}
      </Table>
      {viewingDelivery?.callId && (
        <NotificationCallDetailModal
          callId={viewingDelivery.callId}
          title={viewingDelivery.fullName || viewingDelivery.phone}
          subtitle={`Order ${viewingDelivery.orderRef}`}
          onClose={() => setViewingDelivery(null)}
        />
      )}
    </div>
  );
}
