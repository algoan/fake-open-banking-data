import dayjs from 'dayjs';

import { makeId } from '../../lib/utils';
import { AccountsEntity, TransactionsEntity } from '../../types';

const ACCOUNT_UID_LENGTH: number = 12;
const ACCOUNT_NUMBER_DIGITS: number = 2;

// oxfmt-ignore
const getAccountStr = (account: AccountsEntity, accountName: string): string => [
  'ACCOUNT',                        // model name
  makeId(ACCOUNT_UID_LENGTH),       // account_uid
  accountName,                      // account_number
  formatDate(account.balanceDate),  // balance_date
  account.balance,                  // balance
  getAccountType(account.type),     // account_type
  '',                               // acceptable_uid_regexp
  'false',                          // match_existing
  account.owners?.[0]?.name ?? '',  // owner
  accountName,                      // account_name
  '',                               // payment_source
  '',                               // payment_destination
  account.iban,                     // iban
  account.currency                  // currency
].join('|');

/**
 * @see https://developers.oxlin.io/reference-accounts-api/#section/File-structure
 */
export async function getTextStringFromAcc(accounts: AccountsEntity[]) {
  let txtStr: string = `CREDENTIALS|dev|dev\nCREDENTIALS_OWNER|${accounts[0].owners?.[0]?.name ?? ''}\n`;

  accounts.forEach((account, index) => {
    const accountName =
      account.number !== undefined && account.number !== ''
        ? account.number
        : `account ${(index + 1).toString().padStart(ACCOUNT_NUMBER_DIGITS, '0')}`;

    txtStr += `\n${getAccountStr(account, accountName)}\n`;

    txtStr += getTransactionStr(account.transactions);
  });

  return txtStr;
}

function getAccountType(type: string): string {
  switch (type) {
    case 'CHECKING':
      return 'Checkings';

    case 'SAVINGS':
      return 'Savings';

    case 'LOAN':
      return 'Loans';

    case 'CREDIT_CARD':
      return 'CreditCard';

    default:
      return 'unknown';
  }
}

function getTransactionStr(transactions: TransactionsEntity[]): string {
  let result: string = '';
  for (const transaction of transactions) {
    result += `TRANSACTION|${transaction.amount}|${formatDate(transaction.dates.debitedAt)}|${
      transaction.description
    }\n`;
  }

  return result;
}

function formatDate(date: string | undefined): string {
  return dayjs(date).format('DD/MM/YY');
}
