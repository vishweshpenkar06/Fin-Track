export const HDFC_CSV = `HDFC Bank Statement
Account: XXXXXXXX1234
Statement Period: 01/04/2026 to 31/05/2026

Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance
01/04/2026,UPI-SWIGGY-1234567890@okhdfc,123456,01/04/2026,450.00,,50000.00
02/04/2026,"SALARY CREDIT, ACME INDIA PVT LTD",,02/04/2026,,60000.00,110000.00
05/04/2026,UPI-BIGBASKET-9988776655@okicici,998877,05/04/2026,2345.50,,107654.50
07/04/2026,NETFLIX INDIA MONTHLY,NETFLIX1,07/04/2026,649.00,,107005.50
`

export const ICICI_CSV = `S.No.,Value Date,Transaction Date,Cheque Number,Transaction Remarks,Withdrawal Amount (INR ),Deposit Amount (INR ),Balance (INR)
1,01/04/2026,01/04/2026,,UPI/ZOMATO/456789/ORDER,520.00,,12500.00
2,03/04/2026,03/04/2026,,AMAZON PAY INDIA PRIVATE LIMITED,1299.00,,11201.00
3,10/04/2026,10/04/2026,,NEFT CREDIT FREELANCE PAYMENT,,5000.00,16201.00
`

export const SBI_CSV = `Txn Date,Value Date,Description,Ref No./Cheque No.,Debit,Credit,Balance
01-04-2026,01-04-2026,UPI/OLA/9876543210,R123456,320.00,,45000.00
05-04-2026,05-04-2026,RENT PAYMENT LANDLORD,R123457,18000.00,,27000.00
15-04-2026,15-04-2026,INTEREST CREDIT,R123458,,250.00,27250.00
`

export const AXIS_CSV = `Tran Date,CHQNO,PARTICULARS,DR,CR,BAL,INST NO
01-04-2026,,UPI/UBER/5566778899,250.00,,8000.00,
04-04-2026,,ATM FEE 21.00,21.00,,7979.00,
`

export const GENERIC_CSV = `Date;Description;Amount;Balance
2026-04-01;Whole Foods shopping;-89.40;1000.00
2026-04-02;Salary payment received;2500.00;3500.00
`

export const EXPECTED_HDFC = [
  { date: '2026-04-01', amount: 450, type: 'expense', descriptionIncludes: 'SWIGGY' },
  { date: '2026-04-02', amount: 60000, type: 'income', descriptionIncludes: 'SALARY' },
  { date: '2026-04-05', amount: 2345.5, type: 'expense', descriptionIncludes: 'BIGBASKET' },
  { date: '2026-04-07', amount: 649, type: 'expense', descriptionIncludes: 'NETFLIX' },
]

export const EXPECTED_ICICI = [
  { date: '2026-04-01', amount: 520, type: 'expense' },
  { date: '2026-04-03', amount: 1299, type: 'expense' },
  { date: '2026-04-10', amount: 5000, type: 'income' },
]

export const EXPECTED_SBI = [
  { date: '2026-04-01', amount: 320, type: 'expense' },
  { date: '2026-04-05', amount: 18000, type: 'expense' },
  { date: '2026-04-15', amount: 250, type: 'income' },
]

export const EXPECTED_AXIS = [
  { date: '2026-04-01', amount: 250, type: 'expense' },
  { date: '2026-04-04', amount: 21, type: 'expense' },
]
