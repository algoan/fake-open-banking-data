import { localeOf } from '../templates/locales';
import { AccountsEntity, Sample, Statement, StatementLine, TransactionsEntity } from '../types';

const DIACRITICS: RegExp = new RegExp('[̀-ͯ]', 'g');
const CENTS: number = 100;
const TWO_DIGITS: number = 2;

// Bounds of each part of an ISO 8601 date: YYYY-MM-DD
const YEAR_END: number = 4;
const MONTH_START: number = 5;
const MONTH_END: number = 7;
const DAY_START: number = 8;
const DAY_END: number = 10;

/**
 * The month of an ISO 8601 date, as YYYY-MM.
 * @param date ISO 8601 date
 */
function monthOf(date: string): string {
  return date.slice(0, MONTH_END);
}

/**
 * The year and the month number (1 to 12) of a YYYY-MM month.
 * @param month Month, as YYYY-MM
 */
function yearAndMonth(month: string): [number, number] {
  return [Number(month.slice(0, YEAR_END)), Number(month.slice(MONTH_START, MONTH_END))];
}

/**
 * Pad a day or a month number to two digits.
 * @param value Day or month number
 */
function twoDigits(value: number): string {
  return String(value).padStart(TWO_DIGITS, '0');
}

/**
 * Turn a label into a file-name friendly slug.
 * @param value Label to slugify
 */
export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(DIACRITICS, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * The date a transaction hits the account.
 * @param transaction Transaction entity
 */
function transactionDate(transaction: TransactionsEntity): string {
  return (transaction.dates.debitedAt ?? transaction.dates.bookedAt) as string;
}

/**
 * Round an amount to cents.
 * @param amount Amount to round
 */
function round(amount: number): number {
  return Math.round(amount * CENTS) / CENTS;
}

/**
 * Number of days in a month.
 * @param month Month, as YYYY-MM
 */
function daysIn(month: string): number {
  const [year, monthNumber]: [number, number] = yearAndMonth(month);

  // Day 0 of the next month is the last day of this one; Date.UTC months start at 0.
  return new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
}

/**
 * The last month that had ended by a given date.
 * @param date Reference date
 */
function lastCompleteMonth(date: string): string {
  const month: string = monthOf(date);
  if (Number(date.slice(DAY_START, DAY_END)) >= daysIn(month)) {
    return month;
  }

  const [year, monthNumber]: [number, number] = yearAndMonth(month);
  // Date.UTC months start at 0.
  const previous: Date = new Date(Date.UTC(year, monthNumber - 1, 1));
  previous.setUTCMonth(previous.getUTCMonth() - 1);

  return `${previous.getUTCFullYear()}-${twoDigits(previous.getUTCMonth() + 1)}`;
}

/**
 * The earlier of two dates.
 * @param a First date
 * @param b Second date
 */
function earlier(a: string, b: string): string {
  return Date.parse(a) <= Date.parse(b) ? a : b;
}

/**
 * The later of two dates.
 * @param a First date
 * @param b Second date
 */
function later(a: string, b: string): string {
  return Date.parse(a) >= Date.parse(b) ? a : b;
}

/**
 * Build the monthly statements of a single account, keeping only the months its
 * history covers from the first to the last day. An account whose history holds
 * no transaction up to its balance date gets a single balance-only statement.
 * @param account Account to build statements for
 * @param locale Locale directory the persona lives in
 * @param persona Persona file name, without its extension
 */
export function buildAccountStatements(account: AccountsEntity, locale: string, persona: string): Statement[] {
  const undated: TransactionsEntity | undefined = account.transactions.find(
    (transaction: TransactionsEntity) =>
      transaction.dates?.debitedAt === undefined && transaction.dates?.bookedAt === undefined,
  );
  if (undated !== undefined) {
    throw new Error(
      `${locale}/${persona}: transaction "${undated.description}" of account "${
        account.name ?? account.number
      }" has neither debitedAt nor bookedAt`,
    );
  }

  /**
   * `account.balance` is the balance at `account.balanceDate`, so anything dated
   * after it has not reached the account yet. Such transactions are left out:
   * counting them would shift the reconstructed opening balance of every month
   * of the history.
   */
  const transactions: TransactionsEntity[] = account.transactions
    .filter(
      (transaction: TransactionsEntity) => Date.parse(transactionDate(transaction)) <= Date.parse(account.balanceDate),
    )
    .sort((a: TransactionsEntity, b: TransactionsEntity) => transactionDate(a).localeCompare(transactionDate(b)));

  const accountName: string = account.name ?? account.number ?? localeOf(locale).labels.defaultAccountName;
  const accountSlug: string = slugify(accountName);
  const holders: string[] = (account.owners ?? []).map((owner: { name: string }) => owner.name).filter(Boolean);
  const identity = {
    locale,
    persona,
    accountSlug,
    accountName,
    holders,
    currency: account.currency,
    iban: account.iban,
    bic: account.bic,
  };

  /**
   * The fallback for an account no complete month can be drawn from, either
   * because it holds no transaction at all or because its history covers no
   * month end to end. It is only issued when the last complete month holds no
   * transaction: the balance then never moved over that month, and it is the
   * balance the sample states minus everything booked after the month ended.
   * A month that does hold transactions but is not covered end to end gets no
   * statement, since its opening balance cannot be known.
   */
  const balanceOnly = (): Statement[] => {
    const month: string = lastCompleteMonth(account.balanceDate);
    if (transactions.some((transaction: TransactionsEntity) => transactionDate(transaction).startsWith(month))) {
      return [];
    }

    const monthEnd: string = `${month}-${twoDigits(daysIn(month))}T23:59:59.999Z`;
    const balance: number = round(
      transactions
        .filter((transaction: TransactionsEntity) => Date.parse(transactionDate(transaction)) > Date.parse(monthEnd))
        .reduce((acc: number, transaction: TransactionsEntity) => acc - transaction.amount, account.balance),
    );

    return [
      {
        ...identity,
        period: {
          month,
          start: `${month}-01T12:00:00.000Z`,
          end: `${month}-${twoDigits(daysIn(month))}T12:00:00.000Z`,
        },
        openingBalance: balance,
        closingBalance: balance,
        totalCredit: 0,
        totalDebit: 0,
        lines: [],
      },
    ];
  };

  if (transactions.length === 0) {
    return balanceOnly();
  }

  const total: number = transactions.reduce((acc: number, t: TransactionsEntity) => acc + t.amount, 0);
  let running: number = round(account.balance - total);

  const firstDate: string = transactionDate(transactions[0]);

  const months: string[] = [];
  const byMonth: Record<string, TransactionsEntity[]> = {};
  const lastMonth: string = monthOf(account.balanceDate);
  for (
    const cursor: Date = new Date(`${monthOf(firstDate)}-01T00:00:00.000Z`);
    monthOf(cursor.toISOString()) <= lastMonth;
    cursor.setUTCMonth(cursor.getUTCMonth() + 1)
  ) {
    const month: string = monthOf(cursor.toISOString());
    months.push(month);
    byMonth[month] = [];
  }
  for (const transaction of transactions) {
    byMonth[monthOf(transactionDate(transaction))].push(transaction);
  }

  const statements: Statement[] = months.map((month: string) => {
    const monthTransactions: TransactionsEntity[] = byMonth[month];
    const openingBalance: number = running;

    let totalCredit: number = 0;
    let totalDebit: number = 0;
    const lines: StatementLine[] = monthTransactions.map((transaction: TransactionsEntity) => {
      running = round(running + transaction.amount);
      if (transaction.amount >= 0) {
        totalCredit = round(totalCredit + transaction.amount);
      } else {
        totalDebit = round(totalDebit + Math.abs(transaction.amount));
      }

      return {
        date: transactionDate(transaction),
        description: transaction.description,
        amount: transaction.amount,
      };
    });

    const lastDay: number = daysIn(month);
    const monthStart: string = `${month}-01T12:00:00.000Z`;
    const monthEnd: string = `${month}-${twoDigits(lastDay)}T12:00:00.000Z`;
    const firstOfMonth: string = monthTransactions.length > 0 ? transactionDate(monthTransactions[0]) : monthStart;
    const lastOfMonth: string =
      monthTransactions.length > 0 ? transactionDate(monthTransactions[monthTransactions.length - 1]) : monthStart;

    const start: string = earlier(later(monthStart, firstDate), firstOfMonth);
    const end: string = later(earlier(monthEnd, account.balanceDate), lastOfMonth);

    return {
      ...identity,
      period: { month, start, end },
      openingBalance,
      closingBalance: running,
      totalCredit,
      totalDebit,
      lines,
    };
  });

  const complete: Statement[] = statements.filter(
    ({ period }: Statement) =>
      period.start.slice(DAY_START, DAY_END) === '01' &&
      period.end.slice(0, DAY_END) === `${period.month}-${twoDigits(daysIn(period.month))}`,
  );

  return complete.length > 0 ? complete : balanceOnly();
}

/**
 * Build every monthly statement of every account of a persona.
 * @param sample Persona sample
 * @param locale Locale directory the persona lives in
 * @param persona Persona file name, without its extension
 */
export function buildSampleStatements(sample: Sample, locale: string, persona: string): Statement[] {
  return sample.accounts.reduce(
    (acc: Statement[], account: AccountsEntity) => [...acc, ...buildAccountStatements(account, locale, persona)],
    [],
  );
}

/**
 * File name of the PDF a statement is written to. It carries the locale and the
 * persona, so that every statement of every sample gets a distinct name in a
 * single flat directory, as a GitHub release requires.
 * @param statement Statement to name
 */
export function statementFileName(statement: Statement): string {
  const persona: string = statement.persona
    .normalize('NFD')
    .replace(DIACRITICS, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-|-$/g, '');

  return `${statement.locale}_${persona}_${statement.accountSlug}_${statement.period.month}.pdf`;
}
