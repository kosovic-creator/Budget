"use client";

import { Pencil, Plus, Save, Trash2 } from "lucide-react";
import { useState } from "react";
import { useConfirmation } from "@/components/confirmation-dialog";
import { addBankAddition, addBankDeduction, addFundsToOtp, deleteBankAccount, deleteBankAddition, deleteBankDeduction, saveBankAccount, transferBankCashToOtp, updateBankAddition, updateBankDeduction } from "@/app/actions";
import type { BankAccount } from "@/lib/bank";

interface BankAccountsProps {
  accounts: BankAccount[];
  setAccounts: React.Dispatch<React.SetStateAction<BankAccount[]>>;
  onOtpBalanceChange: (otp: number) => void;
}

function money(value: number) {
  return new Intl.NumberFormat("sr-RS", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

const installmentSuffix = /(?:^|\n)\[broj-rata:(\d+)\]$/;

export default function BankAccounts({ accounts, setAccounts, onOtpBalanceChange }: BankAccountsProps) {
  const { confirmRemoval, confirmation } = useConfirmation();
  const [adding, setAdding] = useState(false);
  const [deductionFormAccountId, setDeductionFormAccountId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [transferAccountId, setTransferAccountId] = useState<string | null>(null);
  const [amountRevision, setAmountRevision] = useState(0);
  const [editingDeductionId, setEditingDeductionId] = useState<string | null>(null);
  const [otpAddFormAccountId, setOtpAddFormAccountId] = useState<string | null>(null);
  const [additionFormAccountId, setAdditionFormAccountId] = useState<string | null>(null);
  const [editingAdditionId, setEditingAdditionId] = useState<string | null>(null);
  const plannedAmount = (account: BankAccount) => account.amount
    - account.deductions.reduce((sum, item) => sum + item.amount, 0)
    + account.additions.reduce((sum, item) => sum + item.amount, 0);
  const savings = accounts
    .filter((account) => /štednja/i.test(account.name))
    .reduce((sum, account) => sum + plannedAmount(account), 0);
  const loanAmount = (account: BankAccount) => /\bkredit\b/i.test(account.name)
    ? Math.max(0, 10000 - savings)
    : plannedAmount(account);
  const total = accounts.reduce((sum, account) => sum + loanAmount(account), 0);

  async function saveAccount(event: React.FormEvent<HTMLFormElement>, account?: BankAccount) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(account?.id ?? "new"); setMessage("");
    const installments = form.get("installments");
    let note = account?.note ?? "";
    if (installments !== null) {
      note = note.replace(installmentSuffix, "");
      if (installments) note = [note, `[broj-rata:${installments}]`].filter(Boolean).join("\n");
    }
    const name = String(form.get("name") ?? "");
    const isLoan = /\bkredit\b/i.test(name);
    const amount = isLoan ? Math.max(0, 10000 - savings) : Number(form.get("amount"));
    const result = await saveBankAccount({ id: account?.id, name, amount, note });
    if (result.success) {
      setAccounts((current) => account ? current.map((item) => item.id === account.id ? { ...result.account, deductions: account.deductions, additions: account.additions } : item) : [...current, result.account]);
      setAdding(false); setMessage("Sačuvano.");
    } else setMessage(result.message);
    setBusy(null);
  }

  async function transferToOtp(event: React.FormEvent<HTMLFormElement>, account: BankAccount) {
    event.preventDefault();
    if (busy) return;
    const amount = Number(new FormData(event.currentTarget).get("transferAmount"));
    setBusy(account.id);
    setMessage("");
    try {
      const result = await transferBankCashToOtp(account.id, amount);
      if (!result.success) {
        setMessage(result.message);
        return;
      }
      setAccounts((current) => current.map((item) => item.id === account.id ? { ...item, amount: result.amount } : item));
      onOtpBalanceChange(result.otp);
      setAmountRevision((revision) => revision + 1);
      setTransferAccountId(null);
      setMessage(`Preneseno na OTP karticu: ${money(amount)} €.`);
    } catch {
      setMessage("Prenos nije potvrđen. Osvježite stranicu prije novog pokušaja.");
    } finally {
      setBusy(null);
    }
  }

  async function removeAccount(account: BankAccount) {
    if (!(await confirmRemoval(`Ukloniti „${account.name}“ i sve njegove planirane stavke?`))) return;
    setBusy(account.id);
    const result = await deleteBankAccount(account.id);
    if (result.success) setAccounts((current) => current.filter((item) => item.id !== account.id)); else setMessage(result.message);
    setBusy(null);
  }

  async function addDeduction(event: React.FormEvent<HTMLFormElement>, account: BankAccount) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(`deduction-${account.id}`); setMessage("");
    const result = await addBankDeduction({ accountId: account.id, description: String(form.get("description") ?? ""), amount: Number(form.get("deductionAmount")) });
    if (result.success) {
      setAccounts((current) => current.map((item) => item.id === account.id ? { ...item, deductions: [...item.deductions, result.deduction] } : item));
      formElement.reset();
      setDeductionFormAccountId(null);
    } else setMessage(result.message);
    setBusy(null);
  }

  async function removeDeduction(accountId: string, deductionId: string) {
    setBusy(deductionId);
    const result = await deleteBankDeduction(deductionId);
    if (result.success) setAccounts((current) => current.map((item) => item.id === accountId ? { ...item, deductions: item.deductions.filter((deduction) => deduction.id !== deductionId) } : item)); else setMessage(result.message);
    setBusy(null);
  }

  async function updateDeduction(event: React.FormEvent<HTMLFormElement>, accountId: string, deductionId: string) {
    event.preventDefault();
    const amount = Number(new FormData(event.currentTarget).get("editDeductionAmount"));
    setBusy(deductionId);
    setMessage("");
    const result = await updateBankDeduction({ id: deductionId, amount });
    if (result.success) {
      setAccounts((current) => current.map((item) => item.id === accountId
        ? { ...item, deductions: item.deductions.map((deduction) => deduction.id === deductionId ? result.deduction : deduction) }
        : item));
      setEditingDeductionId(null);
    } else setMessage(result.message);
    setBusy(null);
  }

  async function addAddition(event: React.FormEvent<HTMLFormElement>, account: BankAccount) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(`addition-${account.id}`);
    setMessage("");
    const result = await addBankAddition({
      accountId: account.id,
      description: String(form.get("additionDescription") ?? ""),
      amount: Number(form.get("additionAmount")),
    });
    if (result.success) {
      setAccounts((current) => current.map((item) => item.id === account.id ? { ...item, additions: [...item.additions, result.addition] } : item));
      formElement.reset();
      setAdditionFormAccountId(null);
    } else setMessage(result.message);
    setBusy(null);
  }

  async function updateAddition(event: React.FormEvent<HTMLFormElement>, accountId: string, additionId: string) {
    event.preventDefault();
    const amount = Number(new FormData(event.currentTarget).get("editAdditionAmount"));
    setBusy(additionId);
    setMessage("");
    const result = await updateBankAddition({ id: additionId, amount });
    if (result.success) {
      setAccounts((current) => current.map((item) => item.id === accountId
        ? { ...item, additions: item.additions.map((addition) => addition.id === additionId ? result.addition : addition) }
        : item));
      setEditingAdditionId(null);
    } else setMessage(result.message);
    setBusy(null);
  }

  async function removeAddition(accountId: string, additionId: string) {
    setBusy(additionId);
    const result = await deleteBankAddition(additionId);
    if (result.success) setAccounts((current) => current.map((item) => item.id === accountId
      ? { ...item, additions: item.additions.filter((addition) => addition.id !== additionId) }
      : item));
    else setMessage(result.message);
    setBusy(null);
  }

  async function addSavingsFundsToOtp(event: React.FormEvent<HTMLFormElement>, account: BankAccount) {
    event.preventDefault();
    if (busy) return;
    const amount = Number(new FormData(event.currentTarget).get("otpAdditionAmount"));
    setBusy(`otp-add-${account.id}`);
    setMessage("");
    try {
      const result = await addFundsToOtp(account.id, amount);
      if (!result.success) {
        setMessage(result.message);
        return;
      }
      setAccounts((current) => current.map((item) => item.id === account.id ? { ...item, amount: result.amount } : item));
      onOtpBalanceChange(result.otp);
      setOtpAddFormAccountId(null);
      const deductions = account.deductions.reduce((sum, item) => sum + item.amount, 0);
      const additions = account.additions.reduce((sum, item) => sum + item.amount, 0);
      setMessage(`Dodato ${money(amount)} € na OTP karticu. Štednja planirana: ${money(result.amount - deductions + additions)} €.`);
    } catch {
      setMessage("Dodavanje sredstava nije potvrđeno. Osvježite stranicu prije novog pokušaja.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="mx-auto max-w-[1440px] px-4 py-4 sm:px-5 md:px-8 md:py-7 lg:px-10">
      {confirmation}
      <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-[0_2px_12px_rgba(24,24,27,0.035)] md:p-6">
        <div>
          <p className="hidden text-sm leading-6 text-zinc-500 sm:block">Računi i planirani odbici.</p>
        </div>

        <div className="mt-5 space-y-4">
          {accounts.length === 0 ? <p className="rounded-xl bg-[#f5f6f7] p-5 text-sm text-[#85888d]">Još nema bankovnih stavki.</p> : accounts.map((account, index) => {
            const isOtpMain = /^otp\s+glavni\b/i.test(account.name.trim());
            const isLoan = /\bkredit\b/i.test(account.name);
            const isSavings = /štednja/i.test(account.name);
            if (isLoan || (index > 0 && !isOtpMain && !isSavings)) {
              return (
                <form key={account.id} onSubmit={(event) => saveAccount(event, account)} className={isLoan
                  ? "grid grid-cols-[minmax(58px,1fr)_82px] items-end gap-1.5 rounded-2xl border border-zinc-200/80 p-3 sm:grid-cols-[minmax(0,1fr)_150px] sm:gap-2 sm:p-4"
                  : "grid grid-cols-[minmax(58px,1fr)_82px_42px_42px] items-end gap-1.5 rounded-2xl border border-zinc-200/80 p-3 sm:grid-cols-[minmax(0,1fr)_150px_44px_44px] sm:gap-2 sm:p-4"}>
                  <Field label="Naziv" name="name" defaultValue={isLoan ? `${account.name.charAt(0).toUpperCase()}${account.name.slice(1)}` : account.name} readOnly={isLoan} />
                  {isLoan ? (
                    <Field label="Iznos (€)" name="amount" type="number" min="0" step="0.01" value={loanAmount(account)} readOnly />
                  ) : (
                    <Field label="Iznos (€)" name="amount" type="number" min="0" step="0.01" defaultValue={account.amount} />
                  )}
                  {!isLoan && (
                    <>
                      <SaveButton disabled={busy === account.id} label={`Sačuvaj ${account.name}`} />
                      <button type="button" onClick={() => removeAccount(account)} disabled={busy === account.id} aria-label={`Ukloni ${account.name}`} className="grid h-11 w-10 place-items-center rounded-xl border border-zinc-200 text-zinc-500 transition hover:bg-rose-50 hover:text-rose-600 active:scale-95 disabled:opacity-50 sm:h-12 sm:w-11"><Trash2 size={17} /></button>
                    </>
                  )}
                  {isLoan && <LoanInstallments account={account} amount={loanAmount(account)} />}
                </form>
              );
            }
            const deductions = account.deductions.reduce((sum, item) => sum + item.amount, 0);
            return (
              <article key={account.id} className="rounded-2xl border border-zinc-200/80 p-4 shadow-[0_2px_10px_rgba(24,24,27,0.025)]">
                <form onSubmit={(event) => saveAccount(event, account)} className="grid grid-cols-[minmax(58px,1fr)_82px_42px_42px] items-end gap-1.5 sm:grid-cols-[minmax(0,1fr)_150px_44px_44px] sm:gap-2">
                  <Field label="Naziv" name="name" defaultValue={account.name} />
                  <Field key={isOtpMain ? amountRevision : isSavings ? account.amount : undefined} label="Iznos (€)" name="amount" type="number" min="0" step="0.01" defaultValue={account.amount} />
                  <SaveButton disabled={busy === account.id} label={`Sačuvaj ${account.name}`} />
                  <button type="button" onClick={() => removeAccount(account)} disabled={busy === account.id} aria-label={`Ukloni ${account.name}`} className="grid h-11 w-10 place-items-center rounded-xl border border-zinc-200 text-zinc-500 transition hover:bg-rose-50 hover:text-rose-600 active:scale-95 disabled:opacity-50 sm:h-12 sm:w-11"><Trash2 size={17} /></button>
                </form>

                {isOtpMain && (
                  <div className="mt-3">
                    <button type="button" aria-expanded={transferAccountId === account.id} disabled={busy !== null}
                      onClick={() => setTransferAccountId((current) => current === account.id ? null : account.id)}
                      className="min-h-11 rounded-xl border border-zinc-200 px-3 text-sm font-bold">Prebaci na OTP karticu</button>
                    {transferAccountId === account.id && (
                      <form onSubmit={(event) => transferToOtp(event, account)} className="mt-2 flex items-end gap-2">
                        <Field label="Iznos prenosa (€)" name="transferAmount" type="number" inputMode="decimal" min="0.01" max={account.amount} step="0.01" disabled={busy !== null} />
                        <button type="submit" disabled={busy !== null} className="min-h-11 rounded-xl bg-emerald-700 px-3 text-sm font-bold text-white disabled:opacity-50">
                          {busy === account.id ? "Čuvanje…" : "Prenesi"}
                        </button>
                      </form>
                    )}
                  </div>
                )}

                <div className="mt-4 border-t border-[#eceeef] pt-4">
                  <p className="text-sm font-bold">Planirani odbici</p>
                  {account.deductions.map((deduction) => (
                    editingDeductionId === deduction.id ? (
                      <form key={deduction.id} onSubmit={(event) => updateDeduction(event, account.id, deduction.id)} className="mt-2 grid grid-cols-[minmax(0,1fr)_90px_auto] items-end gap-2 rounded-xl bg-zinc-50 p-3 min-[430px]:grid-cols-[1fr_140px_auto]">
                        <span className="min-h-11 flex items-center text-sm">{deduction.description}</span>
                        <Field label="Iznos (€)" name="editDeductionAmount" type="number" inputMode="decimal" min="0.01" step="0.01" defaultValue={deduction.amount} />
                        <div className="flex gap-2">
                          <button disabled={busy === deduction.id} aria-label="Sačuvaj izmijenjeni iznos odbitka" title="Sačuvaj" className="grid h-11 w-11 place-items-center rounded-xl bg-zinc-900 text-white disabled:opacity-50"><Save size={17} /></button>
                          <button type="button" onClick={() => setEditingDeductionId(null)} className="h-11 rounded-xl border border-zinc-200 px-3 text-xs font-bold text-zinc-700">Otkaži</button>
                        </div>
                      </form>
                    ) : (
                      <div key={deduction.id} className="mt-2 flex items-center gap-3 rounded-xl bg-zinc-50 px-3 py-2.5">
                        <span className="min-w-0 flex-1 truncate text-sm">{deduction.description}</span><strong className="shrink-0 text-sm">{money(deduction.amount)} €</strong>
                        <button type="button" onClick={() => setEditingDeductionId(deduction.id)} disabled={busy !== null} aria-label={`Izmijeni odbitak ${deduction.description}`} title="Izmijeni iznos" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-zinc-500 transition hover:bg-sky-50 hover:text-sky-700"><Pencil size={15} /></button>
                        <button type="button" onClick={() => removeDeduction(account.id, deduction.id)} disabled={busy === deduction.id} aria-label={`Ukloni odbitak ${deduction.description}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-zinc-500 transition hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button>
                      </div>
                    )
                  ))}
                  {deductionFormAccountId === account.id ? (
                    <form onSubmit={(event) => addDeduction(event, account)} className="mt-3 grid grid-cols-[minmax(0,1fr)_90px] items-end gap-2 rounded-xl bg-zinc-50 p-3 min-[430px]:grid-cols-[1fr_140px_auto]">
                      <Field label="Opis odbitka" name="description" autoFocus />
                      <Field label="Iznos (€)" name="deductionAmount" type="number" inputMode="decimal" min="0.01" step="0.01" />
                      <div className="col-span-2 flex gap-2 min-[430px]:col-span-1">
                        <button disabled={busy === `deduction-${account.id}`} aria-label="Sačuvaj odbitak" title="Sačuvaj" className="grid h-11 w-11 place-items-center rounded-xl bg-zinc-900 text-white transition active:scale-[0.98] disabled:opacity-50 min-[430px]:h-12 min-[430px]:w-12"><Save size={17} /></button>
                        <button type="button" onClick={() => setDeductionFormAccountId(null)} className="h-11 rounded-xl border border-zinc-200 px-3 text-xs font-bold text-zinc-700 min-[430px]:h-12">Otkaži</button>
                      </div>
                    </form>
                  ) : (
                    <button type="button" onClick={() => setDeductionFormAccountId(account.id)} className="mt-3 flex h-11 items-center gap-2 rounded-xl border border-zinc-200 px-3 text-sm font-bold text-zinc-800 transition active:scale-[0.98]"><Plus size={16} /> Dodaj odbitak</button>
                  )}
                  {isSavings && (
                    <div className="mt-5 border-t border-[#eceeef] pt-4">
                      <p className="text-sm font-bold">Planirani dodaci</p>
                      {account.additions.map((addition) => (
                        editingAdditionId === addition.id ? (
                          <form key={addition.id} onSubmit={(event) => updateAddition(event, account.id, addition.id)} className="mt-2 grid grid-cols-[minmax(0,1fr)_90px_auto] items-end gap-2 rounded-xl bg-zinc-50 p-3 min-[430px]:grid-cols-[1fr_140px_auto]">
                            <span className="flex min-h-11 items-center text-sm">{addition.description}</span>
                            <Field label="Iznos (€)" name="editAdditionAmount" type="number" inputMode="decimal" min="0.01" step="0.01" defaultValue={addition.amount} />
                            <div className="flex gap-2">
                              <button disabled={busy === addition.id} aria-label="Sačuvaj izmijenjeni iznos dodatka" title="Sačuvaj" className="grid h-11 w-11 place-items-center rounded-xl bg-zinc-900 text-white disabled:opacity-50"><Save size={17} /></button>
                              <button type="button" onClick={() => setEditingAdditionId(null)} className="h-11 rounded-xl border border-zinc-200 px-3 text-xs font-bold text-zinc-700">Otkaži</button>
                            </div>
                          </form>
                        ) : (
                          <div key={addition.id} className="mt-2 flex items-center gap-3 rounded-xl bg-zinc-50 px-3 py-2.5">
                            <span className="min-w-0 flex-1 truncate text-sm">{addition.description}</span><strong className="shrink-0 text-sm">{money(addition.amount)} €</strong>
                            <button type="button" onClick={() => setEditingAdditionId(addition.id)} disabled={busy !== null} aria-label={`Izmijeni dodatak ${addition.description}`} title="Izmijeni iznos" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-zinc-500 transition hover:bg-sky-50 hover:text-sky-700"><Pencil size={15} /></button>
                            <button type="button" onClick={() => removeAddition(account.id, addition.id)} disabled={busy === addition.id} aria-label={`Ukloni dodatak ${addition.description}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-zinc-500 transition hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button>
                          </div>
                        )
                      ))}
                      {additionFormAccountId === account.id ? (
                        <form onSubmit={(event) => addAddition(event, account)} className="mt-3 grid grid-cols-[minmax(0,1fr)_90px] items-end gap-2 rounded-xl bg-zinc-50 p-3 min-[430px]:grid-cols-[1fr_140px_auto]">
                          <Field label="Opis dodatka" name="additionDescription" autoFocus />
                          <Field label="Iznos (€)" name="additionAmount" type="number" inputMode="decimal" min="0.01" step="0.01" />
                          <div className="col-span-2 flex gap-2 min-[430px]:col-span-1">
                            <button disabled={busy === `addition-${account.id}`} aria-label="Sačuvaj planirani dodatak" title="Sačuvaj" className="grid h-11 w-11 place-items-center rounded-xl bg-zinc-900 text-white transition active:scale-[0.98] disabled:opacity-50 min-[430px]:h-12 min-[430px]:w-12"><Save size={17} /></button>
                            <button type="button" onClick={() => setAdditionFormAccountId(null)} className="h-11 rounded-xl border border-zinc-200 px-3 text-xs font-bold text-zinc-700 min-[430px]:h-12">Otkaži</button>
                          </div>
                        </form>
                      ) : (
                        <button type="button" onClick={() => setAdditionFormAccountId(account.id)} className="mt-3 flex h-11 items-center gap-2 rounded-xl border border-zinc-200 px-3 text-sm font-bold text-zinc-800 transition active:scale-[0.98]"><Plus size={16} /> Dodaj planirani dodatak</button>
                      )}
                    </div>
                  )}
                  <div className="mt-4 flex items-center justify-between rounded-xl bg-emerald-50 px-4 py-3">
                    <span className="text-sm font-semibold text-emerald-950">{isSavings ? "Štednja planirana" : `${account.name} nakon odbitaka`}</span>
                    <strong className="text-emerald-950">{money(isSavings ? plannedAmount(account) : account.amount - deductions)} €</strong>
                  </div>
                  {isSavings && (
                    <div className="mt-3">
                      <button type="button" disabled={busy !== null}
                        onClick={() => setOtpAddFormAccountId((current) => current === account.id ? null : account.id)}
                        aria-expanded={otpAddFormAccountId === account.id}
                        className="min-h-11 rounded-xl border border-zinc-200 px-3 text-sm font-bold disabled:opacity-50">
                        Dodaj sredstva na OTP karticu
                      </button>
                      {otpAddFormAccountId === account.id && (
                        <form onSubmit={(event) => addSavingsFundsToOtp(event, account)} className="mt-2 flex items-end gap-2">
                          <Field label="Iznos za dodavanje (€)" name="otpAdditionAmount" type="number" inputMode="decimal" min="0.01" max={account.amount - deductions} step="0.01" disabled={busy !== null} />
                          <button type="submit" disabled={busy !== null} className="min-h-11 rounded-xl bg-emerald-700 px-3 text-sm font-bold text-white disabled:opacity-50">
                            {busy === `otp-add-${account.id}` ? "Dodavanje…" : "Dodaj"}
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
        <div className="mt-5 flex items-center justify-between rounded-2xl bg-zinc-900 px-4 py-4 text-white shadow-lg shadow-zinc-900/10"><span className="font-semibold">Ukupno</span><strong className="text-xl">{money(total)} €</strong></div>
        <button type="button" onClick={() => setAdding((value) => !value)} className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-zinc-200 px-3 text-sm font-bold text-zinc-800 transition active:scale-[0.98] min-[390px]:w-auto"><Plus size={16} /> {adding ? "Otkaži" : "Dodaj stavku"}</button>
        {adding ? <AccountForm onSubmit={(event) => saveAccount(event)} busy={busy === "new"} /> : null}
        {message ? <p role="status" className="mt-4 text-sm font-medium text-[#66816d]">{message}</p> : null}
      </div>
    </section>
  );
}

function LoanInstallments({ account, amount }: { account: BankAccount; amount: number }) {
  const [count, setCount] = useState(account.note.match(installmentSuffix)?.[1] ?? "");
  const installment = Number.isInteger(Number(count)) && Number(count) > 0 && Number.isFinite(amount) && amount >= 0
    ? amount / Number(count) : null;
  return (
    <fieldset className="col-span-full mt-2 grid grid-cols-2 gap-2 rounded-xl border border-zinc-200 p-3">
      <legend className="px-1 text-sm font-bold">Iznos rate</legend>
      <Field label="Broj rata" name="installments" type="number" min="1" max="10000" step="1"
        required={false} value={count} onChange={(event) => setCount(event.target.value)} />
      <label className="min-w-0 text-[11px] font-semibold text-zinc-700 sm:text-sm">
        Iznos po rati (€)
        <output className="mt-2 flex min-h-11 items-center rounded-xl bg-zinc-50 px-2 text-base font-bold sm:min-h-12">
          {installment === null ? "—" : `${money(installment)} €`}
        </output>
      </label>
    </fieldset>
  );
}

function AccountForm({ onSubmit, busy }: { onSubmit: (event: React.FormEvent<HTMLFormElement>) => void; busy: boolean }) {
  return <form onSubmit={onSubmit} className="mt-5 grid grid-cols-[minmax(0,1fr)_82px_42px] items-end gap-1.5 rounded-2xl bg-zinc-50 p-3 sm:grid-cols-[minmax(0,1fr)_150px_44px] sm:gap-2 sm:p-4"><Field label="Naziv" name="name" /><Field label="Iznos (€)" name="amount" type="number" inputMode="decimal" min="0" step="0.01" /><SaveButton disabled={busy} label="Sačuvaj novu bankovnu stavku" primary /></form>;
}

function Field({ label, required = true, ...props }: { label: string; required?: boolean } & React.InputHTMLAttributes<HTMLInputElement>) {
  return <label className="min-w-0 overflow-hidden text-[11px] font-semibold text-zinc-700 sm:text-sm">{label}<input {...props} required={required} className="mt-2 h-11 w-full min-w-0 rounded-xl border border-zinc-200 bg-white px-2 text-[16px] outline-none transition focus:border-emerald-600 focus:ring-4 focus:ring-emerald-50 sm:h-12 sm:px-3 sm:text-sm" /></label>;
}

function SaveButton({ disabled, label, primary = false }: { disabled: boolean; label: string; primary?: boolean }) {
  return <button disabled={disabled} aria-label={label} title="Sačuvaj" className={`grid h-11 w-10 place-items-center rounded-xl transition active:scale-[0.98] disabled:opacity-50 sm:h-12 sm:w-11 ${primary ? "bg-zinc-900 text-white" : "border border-zinc-200 text-zinc-700"}`}><Save size={17} /></button>;
}
