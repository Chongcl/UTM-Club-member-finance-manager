import { supabase, EquipmentItem, EquipmentLoan, UserProfile, logActivity } from '@/lib/supabase';

export const APPROVAL_REQ_TAG = '[APPROVAL_REQUIRED]';
export const PENDING_APPROVAL_TAG = '[PENDING_APPROVAL]';
export const RETURN_PENDING_TAG = '[RETURN_PENDING]';

export function stripEquipmentTags(text: string | null | undefined): string {
  return String(text || '')
    .replace(/\[APPROVAL_REQUIRED\]/g, '')
    .replace(/\[PENDING_APPROVAL\]/g, '')
    .replace(/\[RETURN_PENDING\]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function isReturnPending(loan: EquipmentLoan): boolean {
  return (
    Boolean(loan.return_pending) ||
    (loan.status as string) === 'Return Pending' ||
    String(loan.purpose || '').includes(RETURN_PENDING_TAG)
  );
}

/** Local (not UTC) YYYY-MM-DD, so Malaysia time doesn't roll back a day before 8 AM. */
export function localDateStr(input: Date | string = new Date()): string {
  const d = typeof input === 'string' ? new Date(input) : input;
  if (isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysStr(dateStr: string, n: number): string {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + n);
  return localDateStr(d);
}

export function enumerateDays(start: string, end: string, maxDays = 400): string[] {
  const out: string[] = [];
  if (!start || !end || end < start) return out;
  let cur = start;
  while (cur <= end && out.length < maxDays) {
    out.push(cur);
    cur = addDaysStr(cur, 1);
  }
  return out;
}

export type LoanApproval = 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';

/** Normalize equipment_loans rows across both original (equipment_id/remarks) and modern (item_id/purpose) schemas. */
export function normalizeEquipmentLoan(raw: Record<string, unknown>): EquipmentLoan {
  const rawStatus = String(raw.status || 'Borrowed');
  const rawPurpose = String(raw.purpose ?? raw.remarks ?? '');
  const hasPendingTag = rawPurpose.includes(PENDING_APPROVAL_TAG);
  const hasReturnTag = rawPurpose.includes(RETURN_PENDING_TAG) || rawStatus === 'Return Pending';

  const explicitRawApproval = raw.approval_status ? String(raw.approval_status) : null;
  const approvalStatus: EquipmentLoan['approval_status'] =
    explicitRawApproval === 'Rejected' || explicitRawApproval === 'Cancelled'
      ? explicitRawApproval
      : rawStatus === 'Pending' || hasPendingTag
      ? 'Pending'
      : explicitRawApproval === 'Pending' || explicitRawApproval === 'Approved'
      ? explicitRawApproval
      : 'Approved';

  const normalizedStatus: EquipmentLoan['status'] =
    rawStatus === 'Returned'
      ? 'Returned'
      : rawStatus === 'Overdue'
      ? 'Overdue'
      : 'Borrowed';

  return {
    id: String(raw.id || ''),
    item_id: String(raw.item_id || raw.equipment_id || ''),
    item_name: String(raw.item_name || raw.equipment_name || ''),
    user_id: String(raw.user_id || ''),
    borrower_name: String(raw.borrower_name || ''),
    matric_no: String(raw.matric_no || ''),
    phone_number: String(raw.phone_number || ''),
    quantity: Number(raw.quantity ?? 1),
    purpose: stripEquipmentTags(rawPurpose),
    borrow_date: String(raw.borrow_date || ''),
    return_date: String(raw.return_date || ''),
    status: normalizedStatus,
    return_pending: hasReturnTag && normalizedStatus !== 'Returned',
    returned_at: raw.returned_at ? String(raw.returned_at) : null,
    approval_status: approvalStatus,
    approved_by: raw.approved_by ? String(raw.approved_by) : null,
    approved_at: raw.approved_at ? String(raw.approved_at) : null,
    deleted_at: raw.deleted_at ? String(raw.deleted_at) : null,
    deleted_by: raw.deleted_by ? String(raw.deleted_by) : null,
    created_at: String(raw.created_at || ''),
  };
}

/** Normalize equipment_items rows across both original (remarks) and modern (notes/available_quantity) schemas. */
export function normalizeEquipmentItem(
  raw: Record<string, unknown>,
  loans?: EquipmentLoan[]
): EquipmentItem {
  const id = String(raw.id || '');
  const total = Number(raw.total_quantity ?? 1);
  const rawNotes = String(raw.notes ?? raw.remarks ?? '');
  const requiresApproval = Boolean(raw.requires_approval) || rawNotes.includes(APPROVAL_REQ_TAG);

  let avail: number;
  if (raw.available_quantity !== undefined && raw.available_quantity !== null) {
    avail = Math.max(0, Math.min(total, Number(raw.available_quantity)));
  } else if (loans) {
    const today = localDateStr();
    avail = Math.max(0, total - unitsInUseOnDay(loans, id, today, today));
  } else {
    avail = total;
  }

  return {
    id,
    item_name: String(raw.item_name || raw.equipment_name || ''),
    category: String(raw.category || 'Sports / Chess Sets'),
    total_quantity: total,
    available_quantity: avail,
    location: String(raw.location || 'Club Storage Room'),
    notes: stripEquipmentTags(rawNotes),
    requires_approval: requiresApproval,
    deleted_at: raw.deleted_at ? String(raw.deleted_at) : null,
    deleted_by: raw.deleted_by ? String(raw.deleted_by) : null,
    created_at: String(raw.created_at || ''),
  };
}

/** Old rows (before the approval feature) have no approval_status → treat as Approved unless status is Pending. */
export function approvalOf(loan: EquipmentLoan): LoanApproval {
  if (loan.approval_status) return loan.approval_status as LoanApproval;
  if ((loan.status as string) === 'Pending') return 'Pending';
  return 'Approved';
}

/** Does this loan block stock on the given calendar day? */
export function loanOccupiesDay(loan: EquipmentLoan, day: string, today: string): boolean {
  const a = approvalOf(loan);
  if (a === 'Rejected' || a === 'Cancelled' || a === 'Pending') return false;
  if (!loan.borrow_date || loan.borrow_date > day) return false;
  if (loan.status === 'Returned' && !isReturnPending(loan)) {
    const end = loan.returned_at ? localDateStr(loan.returned_at) : loan.return_date;
    return day <= (end || loan.return_date);
  }
  // Not returned yet (or pending admin return verification): occupies until due date or today if overdue.
  return day <= loan.return_date || loan.return_date < today;
}

export function unitsInUseOnDay(loans: EquipmentLoan[], itemId: string, day: string, today: string): number {
  return loans
    .filter((l) => l.item_id === itemId && loanOccupiesDay(l, day, today))
    .reduce((s, l) => s + Number(l.quantity || 0), 0);
}

/** Always deduct active/unreturned loans and honor lower manual Admin/Owner stock caps. */
export function effectiveAvailableToday(
  item: EquipmentItem,
  loans: EquipmentLoan[],
  today = localDateStr()
): number {
  const total = Math.max(0, Number(item.total_quantity || 0));
  const computedFromLoans = Math.max(0, total - unitsInUseOnDay(loans, item.id, today, today));
  if (
    item.available_quantity !== undefined &&
    item.available_quantity !== null &&
    Number.isFinite(Number(item.available_quantity))
  ) {
    const dbAvail = Math.max(0, Math.min(total, Number(item.available_quantity)));
    return Math.min(computedFromLoans, dbAvail);
  }
  return computedFromLoans;
}

export function maxUnitsInUseInRange(
  loans: EquipmentLoan[],
  itemId: string,
  start: string,
  end: string,
  today: string
): number {
  let max = 0;
  for (const day of enumerateDays(start, end)) {
    max = Math.max(max, unitsInUseOnDay(loans, itemId, day, today));
  }
  return max;
}

export function availableForRange(
  item: EquipmentItem,
  loans: EquipmentLoan[],
  start: string,
  end: string,
  today: string
): number {
  const total = Math.max(0, Number(item.total_quantity || 0));
  const todayUsed = unitsInUseOnDay(loans, item.id, today, today);
  const availToday = effectiveAvailableToday(item, loans, today);
  const adminCap = Math.min(total, availToday + todayUsed);
  return Math.max(0, adminCap - maxUnitsInUseInRange(loans, item.id, start, end, today));
}

/** Equipment QR payload printed on stickers. */
export function equipmentQrPayload(itemId: string, unitNo?: number): string {
  return `CLUBSYNC_EQ::v1::${itemId}${unitNo ? `::${unitNo}` : ''}`;
}

export function qrImageUrl(data: string, size = 220): string {
  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=8&data=${encodeURIComponent(data)}`;
}

export const MIGRATION_HINT =
  'The database needs the latest update first. Ask the owner to run the new SQL migration in Supabase.';

interface SubmitLoanArgs {
  item: EquipmentItem;
  loans: EquipmentLoan[];
  profile: UserProfile;
  quantity: number;
  startDate: string;
  endDate: string;
  purpose: string;
}

export interface SubmitLoanResult {
  ok: boolean;
  error?: string;
  quantity: number;
  approval: 'Pending' | 'Approved';
  isFuture: boolean;
}

/** Shared by the Equipment page and the on-the-spot QR scanner. */
export async function submitLoanRequest({
  item,
  loans,
  profile,
  quantity,
  startDate,
  endDate,
  purpose,
}: SubmitLoanArgs): Promise<SubmitLoanResult> {
  const today = localDateStr();
  const approval: 'Pending' | 'Approved' = item.requires_approval ? 'Pending' : 'Approved';
  const isFuture = startDate > today;
  const base: SubmitLoanResult = { ok: false, quantity, approval, isFuture };

  if (!startDate || !endDate || endDate < startDate) {
    return { ...base, error: 'Return date must be on or after the start date.' };
  }
  const avail = availableForRange(item, loans, startDate, endDate, today);
  if (avail <= 0) {
    return { ...base, error: 'No stock is free for those dates. Try different dates.' };
  }
  if (quantity > avail) {
    return { ...base, error: `Only ${avail} unit(s) are free for the whole period ${startDate} → ${endDate}.` };
  }

  const cleanPurpose = stripEquipmentTags(purpose) || 'Club Activity';
  const taggedPurpose =
    approval === 'Pending' ? `${cleanPurpose} ${PENDING_APPROVAL_TAG}`.trim() : cleanPurpose;

  const modernCore = {
    item_id: item.id,
    item_name: item.item_name,
    user_id: profile.id,
    borrower_name: profile.full_name,
    matric_no: profile.matric_no,
    phone_number: profile.phone_number || '',
    quantity,
    purpose: cleanPurpose,
    borrow_date: startDate,
    return_date: endDate,
    status: 'Borrowed',
  };

  const candidates: Record<string, unknown>[] =
    approval === 'Pending'
      ? [
          // 1. Modern schema with explicit approval_status + tag backup in case DB default overrides
          { ...modernCore, purpose: taggedPurpose, approval_status: 'Pending' },
          // 2. Legacy/partial schema if status allows 'Pending'
          { ...modernCore, purpose: taggedPurpose, status: 'Pending' },
          // 3. Fallback guaranteed to preserve Pending status even under strict status CHECK constraints
          { ...modernCore, purpose: taggedPurpose, status: 'Borrowed' },
          // 4. Original schema fallback with [PENDING_APPROVAL] tag in remarks
          {
            equipment_id: item.id,
            equipment_name: item.item_name,
            user_id: profile.id,
            borrower_name: profile.full_name,
            matric_no: profile.matric_no,
            phone_number: profile.phone_number || '',
            quantity,
            application_date: today,
            borrow_date: startDate,
            return_date: endDate,
            status: 'Borrowed',
            remarks: taggedPurpose,
          },
        ]
      : [
          { ...modernCore, approval_status: 'Approved' },
          modernCore,
          {
            equipment_id: item.id,
            equipment_name: item.item_name,
            user_id: profile.id,
            borrower_name: profile.full_name,
            matric_no: profile.matric_no,
            phone_number: profile.phone_number || '',
            quantity,
            application_date: today,
            borrow_date: startDate,
            return_date: endDate,
            status: 'Borrowed',
            remarks: cleanPurpose,
          },
        ];

  let lastError: string | null = null;
  let inserted = false;
  for (const payload of candidates) {
    const { error } = await supabase.from('equipment_loans').insert(payload);
    if (!error) {
      inserted = true;
      break;
    }
    lastError = error.message;
  }

  if (!inserted) {
    return { ...base, error: lastError || 'Could not save borrow record.' };
  }

  // Only deduct available_quantity immediately for Approved non-future borrows
  if (!isFuture && approval === 'Approved') {
    const currentAvail = effectiveAvailableToday(item, loans, today);
    const nextAvail = Math.max(0, currentAvail - quantity);
    await supabase
      .from('equipment_items')
      .update({ available_quantity: nextAvail })
      .eq('id', item.id);
  }

  void logActivity(
    profile,
    'Equipment',
    approval === 'Pending' ? 'Equipment request' : isFuture ? 'Equipment reserved' : 'Equipment borrowed',
    `${profile.full_name} (${profile.matric_no}) ${
      approval === 'Pending' ? 'requested' : isFuture ? 'reserved' : 'borrowed'
    } ${quantity}x ${item.item_name} for ${startDate} → ${endDate}` +
      (cleanPurpose ? ` — ${cleanPurpose}` : '')
  );

  return { ok: true, quantity, approval, isFuture };
}

/** Update equipment_loans with graceful column/schema fallbacks. */
export async function updateLoanWithFallback(
  loanId: string,
  candidates: Record<string, unknown>[]
): Promise<{ ok: boolean; error?: string }> {
  let lastError: string | undefined;
  for (const payload of candidates) {
    const { error } = await supabase.from('equipment_loans').update(payload).eq('id', loanId);
    if (!error) return { ok: true };
    lastError = error.message;
  }
  return { ok: false, error: lastError };
}

/** Member submits return request; loan stays active/occupying stock until an Admin verifies it. */
export async function markLoanReturnPending(
  loan: EquipmentLoan,
  actor: UserProfile
): Promise<{ ok: boolean; error?: string }> {
  const cleanPurpose = stripEquipmentTags(loan.purpose) || 'Club Activity';
  const taggedPurpose = `${cleanPurpose} ${RETURN_PENDING_TAG}`.trim();
  const res = await updateLoanWithFallback(loan.id, [
    { purpose: taggedPurpose },
    { remarks: taggedPurpose },
  ]);
  if (!res.ok) return res;

  void logActivity(
    actor,
    'Equipment',
    'Equipment return requested',
    `${actor.full_name} (${actor.matric_no}) marked ${loan.quantity}x ${loan.item_name} for return verification`
  );
  return { ok: true };
}

/** Admin verifies physical return (or reverts false return claim) and updates availability cleanly. */
export async function markLoanReturnedVerified(
  item: EquipmentItem | undefined,
  loan: EquipmentLoan,
  loansBefore: EquipmentLoan[],
  actor: UserProfile
): Promise<{ ok: boolean; error?: string }> {
  const nowIso = new Date().toISOString();
  const cleanPurpose = stripEquipmentTags(loan.purpose);
  const res = await updateLoanWithFallback(loan.id, [
    { status: 'Returned', returned_at: nowIso, purpose: cleanPurpose },
    { status: 'Returned', returned_at: nowIso },
    { status: 'Returned', remarks: cleanPurpose },
    { status: 'Returned' },
  ]);
  if (!res.ok) return res;

  if (item) {
    const loansAfter = loansBefore.map((l) =>
      l.id === loan.id
        ? { ...l, status: 'Returned' as const, return_pending: false, returned_at: nowIso }
        : l
    );
    await syncAvailabilityToday(item, loansAfter, loansBefore);
  }

  void logActivity(
    actor,
    'Equipment',
    'Equipment return verified',
    `${actor.full_name} verified return of ${loan.quantity}x ${loan.item_name} from ${loan.borrower_name} (${loan.matric_no})`
  );
  return { ok: true };
}

/** Re-sync equipment_items.available_quantity preserving any manual Admin/Owner adjustment. */
export async function syncAvailabilityToday(
  item: EquipmentItem,
  loansAfter: EquipmentLoan[],
  loansBefore?: EquipmentLoan[]
) {
  const today = localDateStr();
  const total = Math.max(0, Number(item.total_quantity || 0));
  const afterInUse = unitsInUseOnDay(loansAfter, item.id, today, today);
  let nextAvail = Math.max(0, total - afterInUse);

  if (loansBefore && item.available_quantity !== undefined && item.available_quantity !== null) {
    const beforeInUse = unitsInUseOnDay(loansBefore, item.id, today, today);
    const expectedBefore = Math.max(0, total - beforeInUse);
    const manualOffset = Number(item.available_quantity) - expectedBefore;
    nextAvail = Math.max(0, Math.min(total, nextAvail + manualOffset));
  }

  await supabase
    .from('equipment_items')
    .update({ available_quantity: nextAvail })
    .eq('id', item.id);
}
