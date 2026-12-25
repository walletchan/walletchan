import test from "node:test";
import { exerciseBase } from "./baseExecutionFixture";
test("A funded imported key can choose a Base refill with Base hidden and keep the original sender", t=>exerciseBase(t,false));
