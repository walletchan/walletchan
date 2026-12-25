import test from "node:test";
import { exerciseBase } from "./baseExecutionFixture";

test("Ledger signs before funding and the worker submits the exact bytes once after disconnect", t=>exerciseBase(t,true));
