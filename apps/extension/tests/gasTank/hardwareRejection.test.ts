import test from "node:test";
import { exerciseBase } from "./baseExecutionFixture";

test("a rejected hardware send preserves the delivered refill without a phantom hash", t=>exerciseBase(t,true,true));
