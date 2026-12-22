import ExpensesView from "./ExpensesView";

/** Everyone can open Expenses: staff see their own requests, people who manage expenses see everyone's. */
export default function ExpensesPage() {
  return <ExpensesView />;
}
