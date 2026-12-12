-- SPDX-License-Identifier: GPL-3.0-only
-- Actual ABI and module probe for the separately built fixed Windows runtime.
assert(not arg[1], "UNEXPECTED_ARGUMENT")
assert(jit and jit.os=="Windows" and jit.arch=="x64", "WRONG_ENGINE")
local u=require("lua-utf8")
assert(type(u)=="table" and u.len("\195\169x")==2, "LUA_MODULE_MISSING")
io.write("POB2_WINDOWS_ABI_OK\n")
