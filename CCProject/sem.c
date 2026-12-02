#include "sem.h"
#include "custom.tab.h"

#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

extern const char *trace_current_filename;

typedef struct Ann {
    const Node *node;
    char *tac_name;
    struct Ann *next;
} Ann;

typedef struct Scope {
    Symbol *syms;
    struct Scope *parent;
} Scope;

static SemResult *result;
static Scope *scope;
static const char *cur_func;
static DataType cur_ret;
static int saw_return;

static void *xcalloc(size_t n, size_t size) {
    void *p = calloc(n, size);
    if (!p) {
        fputs("trace: out of memory\n", stderr);
        exit(EXIT_FAILURE);
    }
    return p;
}

static char *xstrdup(const char *s) {
    size_t n = strlen(s) + 1;
    char *p = xcalloc(n, 1);
    memcpy(p, s, n);
    return p;
}

static void sem_error(int line, int col, const char *fmt, ...) {
    va_list ap;
    fprintf(stderr, "%s:%d:%d: semantic: ",
            trace_current_filename ? trace_current_filename : "<input>",
            line > 0 ? line : 1, col > 0 ? col : 1);
    va_start(ap, fmt);
    vfprintf(stderr, fmt, ap);
    va_end(ap);
    fputc('\n', stderr);
    result->errors++;
}

static void push_scope(void) {
    Scope *s = xcalloc(1, sizeof *s);
    s->parent = scope;
    scope = s;
}

static void pop_scope(void) {
    Scope *dead = scope;
    scope = dead->parent;
    free(dead);
}

static void annotate(const Node *node, const char *tac) {
    Ann *a = xcalloc(1, sizeof *a);
    a->node = node;
    a->tac_name = xstrdup(tac);
    a->next = result->anns;
    result->anns = a;
}

const char *sem_tac_name(const SemResult *sem, const Node *node) {
    for (Ann *a = sem ? sem->anns : NULL; a; a = a->next) {
        if (a->node == node) return a->tac_name;
    }
    return NULL;
}

static Symbol *lookup_here(const char *name) {
    for (Symbol *s = scope->syms; s; s = s->scope_next) {
        if (strcmp(s->name, name) == 0) return s;
    }
    return NULL;
}

static Symbol *lookup(const char *name) {
    for (Scope *sc = scope; sc; sc = sc->parent) {
        for (Symbol *s = sc->syms; s; s = s->scope_next) {
            if (strcmp(s->name, name) == 0) return s;
        }
    }
    return NULL;
}

static int shadows(const char *func, const char *name) {
    int n = 0;
    for (Symbol *s = result->symbols; s; s = s->next) {
        if (s->kind == SYM_FUNC) continue;
        if (!s->func || !func || strcmp(s->func, func) != 0) continue;
        if (strcmp(s->name, name) == 0) n++;
    }
    return n;
}

static char *make_tac(const char *func, const char *name, int shadow) {
    char buf[256];
    if (!func) snprintf(buf, sizeof buf, "g.%s", name);
    else if (shadow == 0) snprintf(buf, sizeof buf, "%s.%s", func, name);
    else snprintf(buf, sizeof buf, "%s.%s.%d", func, name, shadow);
    return xstrdup(buf);
}

static Symbol *add_symbol(SymKind kind, const char *name, DataType type, const char *func) {
    Symbol *s = xcalloc(1, sizeof *s);
    s->name = xstrdup(name);
    s->kind = kind;
    s->type = type;
    s->param_index = -1;
    s->array_len = -1;
    if (func) s->func = xstrdup(func);
    if (kind == SYM_FUNC) s->tac_name = xstrdup(name);
    else s->tac_name = make_tac(func, name, func ? shadows(func, name) : 0);
    s->scope_next = scope->syms;
    scope->syms = s;
    s->next = result->symbols;
    result->symbols = s;
    return s;
}

static int is_numeric(DataType t) {
    return t == TYPE_NUM || t == TYPE_REAL;
}

static int assignable(DataType dst, DataType src) {
    if (dst == src) return 1;
    if (dst == TYPE_REAL && src == TYPE_NUM) return 1;
    return 0;
}

static DataType num_result(DataType a, DataType b) {
    if (a == TYPE_REAL || b == TYPE_REAL) return TYPE_REAL;
    return TYPE_NUM;
}

static int field_slot(const char *name) {
    if (strcmp(name, "id") == 0) return 0;
    if (strcmp(name, "seq") == 0) return 1;
    if (strcmp(name, "pid") == 0) return 2;
    if (strcmp(name, "parent") == 0) return 3;
    if (strcmp(name, "op") == 0) return 4;
    if (strcmp(name, "target") == 0) return 5;
    return -1;
}

static DataType check_expr(Expr *e);
static void check_stmt(Stmt *s);
static void check_block(Block *b, int function_body);

static DataType check_index(Expr *e) {
    Symbol *s = lookup(e->data.index.name);
    DataType idx = check_expr(e->data.index.index);
    if (!s) {
        sem_error(e->base.line, e->base.col, "undeclared name '%s'", e->data.index.name);
        return TYPE_UNKNOWN;
    }
    if (s->kind != SYM_ARRAY) {
        sem_error(e->base.line, e->base.col, "'%s' is not an array", e->data.index.name);
        return TYPE_UNKNOWN;
    }
    if (idx != TYPE_UNKNOWN && idx != TYPE_NUM)
        sem_error(e->data.index.index->base.line, e->data.index.index->base.col, "index must be num");
    annotate((Node *)e, s->tac_name);
    return s->type;
}

static DataType check_var(Expr *e, int as_value) {
    Symbol *s = lookup(e->data.var.name);
    if (!s) {
        sem_error(e->base.line, e->base.col, "undeclared name '%s'", e->data.var.name);
        return TYPE_UNKNOWN;
    }
    if (s->kind == SYM_FUNC) {
        sem_error(e->base.line, e->base.col, "function '%s' is not a variable", e->data.var.name);
        return TYPE_UNKNOWN;
    }
    if (s->kind == SYM_ARRAY) {
        sem_error(e->base.line, e->base.col,
                  as_value ? "array '%s' needs an index" : "cannot assign an array",
                  e->data.var.name);
        return TYPE_UNKNOWN;
    }
    annotate((Node *)e, s->tac_name);
    return s->type;
}

static DataType check_lvalue(Expr *e) {
    DataType t = TYPE_UNKNOWN;
    if (!e) return TYPE_UNKNOWN;
    if (e->expr_kind == EXPR_INDEX) t = check_index(e);
    else if (e->expr_kind == EXPR_VAR) t = check_var(e, 0);
    else sem_error(e->base.line, e->base.col, "not an lvalue");
    e->type = t;
    return t;
}

static int literal_zero(Expr *e) {
    if (!e || e->expr_kind != EXPR_LITERAL || !e->data.literal) return 0;
    if (e->data.literal->kind == LIT_NUM) return e->data.literal->value.num == 0;
    if (e->data.literal->kind == LIT_REAL) return e->data.literal->value.real == 0.0;
    return 0;
}

static int pure_literal(Expr *e) {
    return e && e->expr_kind == EXPR_LITERAL;
}

static void check_event(EventLit *ev) {
    int seen[6] = {0};
    if (!ev) return;
    for (NodeList *n = ev->fields; n; n = n->next) {
        FieldInit *f = (FieldInit *)n->node;
        int slot = field_slot(f->name);
        if (slot < 0) {
            sem_error(f->base.line, f->base.col, "unknown field '%s'", f->name);
            continue;
        }
        if (seen[slot]) sem_error(f->base.line, f->base.col, "repeated field '%s'", f->name);
        seen[slot] = 1;
        if (!f->value) continue;
        if (slot <= 3) {
            if (f->value->kind != LIT_NUM)
                sem_error(f->value->base.line, f->value->base.col, "field '%s' must be a num literal", f->name);
        } else if (f->value->kind != LIT_TEXT) {
            sem_error(f->value->base.line, f->value->base.col, "field '%s' must be a text literal", f->name);
        }
    }
    static const char *names[] = {"id", "seq", "pid", "parent", "op", "target"};
    for (int i = 0; i < 6; i++) {
        if (!seen[i]) sem_error(ev->base.line, ev->base.col, "missing field '%s'", names[i]);
    }
}

static DataType check_expr(Expr *e) {
    if (!e) return TYPE_UNKNOWN;
    switch (e->expr_kind) {
    case EXPR_LITERAL: {
        DataType t = TYPE_UNKNOWN;
        switch (e->data.literal->kind) {
        case LIT_NUM: t = TYPE_NUM; break;
        case LIT_REAL: t = TYPE_REAL; break;
        case LIT_CHAR: t = TYPE_CHAR; break;
        case LIT_TEXT: t = TYPE_TEXT; break;
        case LIT_BOOL: t = TYPE_BOOL; break;
        }
        e->type = t;
        return t;
    }
    case EXPR_VAR:
        e->type = check_var(e, 1);
        return e->type;
    case EXPR_INDEX:
        e->type = check_index(e);
        return e->type;
    case EXPR_FIELD: {
        Symbol *s = lookup(e->data.field.base_name);
        int slot = field_slot(e->data.field.field_name);
        if (e->data.field.index) {
            DataType idx = check_expr(e->data.field.index);
            if (idx != TYPE_UNKNOWN && idx != TYPE_NUM)
                sem_error(e->data.field.index->base.line, e->data.field.index->base.col, "index must be num");
        }
        if (!s) {
            sem_error(e->base.line, e->base.col, "undeclared name '%s'", e->data.field.base_name);
            e->type = TYPE_UNKNOWN;
            return e->type;
        }
        if (e->data.field.index) {
            if (s->kind != SYM_ARRAY || s->type != TYPE_EVENT)
                sem_error(e->base.line, e->base.col, "'%s' is not an event array", e->data.field.base_name);
        } else if (s->kind != SYM_VAR || s->type != TYPE_EVENT) {
            sem_error(e->base.line, e->base.col, "'%s' is not an event", e->data.field.base_name);
        }
        if (slot < 0) {
            sem_error(e->base.line, e->base.col, "unknown field '%s'", e->data.field.field_name);
            e->type = TYPE_UNKNOWN;
        } else {
            e->type = slot <= 3 ? TYPE_NUM : TYPE_TEXT;
        }
        annotate((Node *)e, s->tac_name);
        return e->type;
    }
    case EXPR_CALL: {
        Symbol *s = lookup(e->data.call.name);
        int argc = 0;
        int i = 0;
        if (!s) sem_error(e->base.line, e->base.col, "undeclared name '%s'", e->data.call.name);
        else if (s->kind != SYM_FUNC)
            sem_error(e->base.line, e->base.col, "'%s' is not a function", e->data.call.name);
        for (NodeList *a = e->data.call.args; a; a = a->next) argc++;
        for (NodeList *a = e->data.call.args; a; a = a->next, i++) {
            DataType at = check_expr((Expr *)a->node);
            if (s && s->kind == SYM_FUNC && i < s->nparams && at != TYPE_UNKNOWN &&
                !assignable(s->params[i], at)) {
                sem_error(((Expr *)a->node)->base.line, ((Expr *)a->node)->base.col,
                          "argument type mismatch in call to '%s'", e->data.call.name);
            }
        }
        if (s && s->kind == SYM_FUNC && argc != s->nparams)
            sem_error(e->base.line, e->base.col, "wrong number of arguments for '%s'", e->data.call.name);
        e->type = (s && s->kind == SYM_FUNC) ? s->type : TYPE_UNKNOWN;
        return e->type;
    }
    case EXPR_ASSIGN: {
        Stmt *st = e->data.assignment;
        DataType lt = check_lvalue(st->data.assign.target);
        DataType rt = check_expr(st->data.assign.value);
        if (lt != TYPE_UNKNOWN && rt != TYPE_UNKNOWN && !assignable(lt, rt))
            sem_error(st->base.line, st->base.col, "type mismatch");
        e->type = lt;
        return lt;
    }
    case EXPR_UNARY: {
        DataType t = check_expr(e->data.unary.operand);
        int op = e->data.unary.op;
        if (t == TYPE_UNKNOWN) {
            e->type = TYPE_UNKNOWN;
            return e->type;
        }
        if (op == NOT) {
            if (t != TYPE_BOOL) sem_error(e->base.line, e->base.col, "operator ! needs bool");
            e->type = t == TYPE_BOOL ? TYPE_BOOL : TYPE_UNKNOWN;
            return e->type;
        }
        if (!is_numeric(t)) {
            sem_error(e->base.line, e->base.col, "unary operator needs num or real");
            e->type = TYPE_UNKNOWN;
            return e->type;
        }
        e->type = t;
        return t;
    }
    case EXPR_BINARY: {
        DataType lt = check_expr(e->data.binary.left);
        DataType rt = check_expr(e->data.binary.right);
        int op = e->data.binary.op;
        if (lt == TYPE_UNKNOWN || rt == TYPE_UNKNOWN) {
            e->type = TYPE_UNKNOWN;
            return e->type;
        }
        if (op == AND || op == OR) {
            if (lt != TYPE_BOOL || rt != TYPE_BOOL)
                sem_error(e->base.line, e->base.col, "operator needs bool operands");
            e->type = (lt == TYPE_BOOL && rt == TYPE_BOOL) ? TYPE_BOOL : TYPE_UNKNOWN;
            return e->type;
        }
        if (op == EQ || op == NE || op == LT || op == GT || op == LE || op == GE) {
            int ok = 0;
            if (is_numeric(lt) && is_numeric(rt)) ok = 1;
            if ((op == EQ || op == NE) && lt == rt &&
                (lt == TYPE_CHAR || lt == TYPE_TEXT || lt == TYPE_BOOL)) ok = 1;
            if (!ok) sem_error(e->base.line, e->base.col, "operands cannot be compared");
            e->type = ok ? TYPE_BOOL : TYPE_UNKNOWN;
            return e->type;
        }
        if (op == PLUS && lt == TYPE_TEXT && rt == TYPE_TEXT) {
            e->type = TYPE_TEXT;
            return e->type;
        }
        if (op == PERCENT) {
            if (lt != TYPE_NUM || rt != TYPE_NUM) {
                sem_error(e->base.line, e->base.col, "remainder needs num operands");
                e->type = TYPE_UNKNOWN;
                return e->type;
            }
            if (literal_zero(e->data.binary.right))
                sem_error(e->base.line, e->base.col, "division by zero");
            e->type = TYPE_NUM;
            return e->type;
        }
        if (!is_numeric(lt) || !is_numeric(rt)) {
            sem_error(e->base.line, e->base.col, "operator needs numeric operands");
            e->type = TYPE_UNKNOWN;
            return e->type;
        }
        if (op == SLASH && pure_literal(e->data.binary.left) && literal_zero(e->data.binary.right))
            sem_error(e->base.line, e->base.col, "division by zero");
        e->type = num_result(lt, rt);
        return e->type;
    }
    }
    e->type = TYPE_UNKNOWN;
    return TYPE_UNKNOWN;
}

static void check_condition(Expr *e) {
    DataType t = check_expr(e);
    if (t != TYPE_UNKNOWN && t != TYPE_BOOL)
        sem_error(e->base.line, e->base.col, "condition must be bool");
}

static int has_return_stmt(const Stmt *s);

static int has_return_block(const Block *b) {
    if (!b) return 0;
    for (NodeList *n = b->items; n; n = n->next) {
        if (n->node->kind == NODE_STMT && has_return_stmt((Stmt *)n->node)) return 1;
    }
    return 0;
}

static int has_return_stmt(const Stmt *s) {
    if (!s) return 0;
    switch (s->stmt_kind) {
    case STMT_RETURN: return 1;
    case STMT_IF:
        return has_return_stmt(s->data.if_stmt.then_branch) || has_return_stmt(s->data.if_stmt.else_branch);
    case STMT_BLOCK: return has_return_block(s->data.block_stmt.block);
    case STMT_WHILE: return has_return_stmt(s->data.while_stmt.body);
    case STMT_DO_WHILE: return has_return_stmt(s->data.do_while_stmt.body);
    case STMT_FOR: return has_return_stmt(s->data.for_stmt.body);
    case STMT_SWITCH:
        for (NodeList *n = s->data.switch_stmt.cases; n; n = n->next) {
            if (has_return_stmt(((Case *)n->node)->body)) return 1;
        }
        return has_return_stmt(s->data.switch_stmt.default_stmt);
    default: return 0;
    }
}

static void check_write(Expr *e, int line, int col) {
    DataType t = check_expr(e);
    if (t == TYPE_EVENT) sem_error(line, col, "cannot write an event");
    else if (t != TYPE_UNKNOWN && t != TYPE_NUM && t != TYPE_REAL && t != TYPE_CHAR &&
             t != TYPE_TEXT && t != TYPE_BOOL)
        sem_error(line, col, "cannot write this value");
}

static void check_stmt(Stmt *s) {
    if (!s) return;
    switch (s->stmt_kind) {
    case STMT_BLOCK:
        check_block(s->data.block_stmt.block, 0);
        break;
    case STMT_ASSIGN: {
        DataType lt = check_lvalue(s->data.assign.target);
        DataType rt = check_expr(s->data.assign.value);
        if (lt != TYPE_UNKNOWN && rt != TYPE_UNKNOWN && !assignable(lt, rt))
            sem_error(s->base.line, s->base.col, "type mismatch");
        break;
    }
    case STMT_IF:
        check_condition(s->data.if_stmt.condition);
        check_stmt(s->data.if_stmt.then_branch);
        check_stmt(s->data.if_stmt.else_branch);
        break;
    case STMT_WHILE:
        check_condition(s->data.while_stmt.condition);
        check_stmt(s->data.while_stmt.body);
        break;
    case STMT_DO_WHILE:
        check_stmt(s->data.do_while_stmt.body);
        check_condition(s->data.do_while_stmt.condition);
        break;
    case STMT_FOR:
        check_stmt(s->data.for_stmt.init);
        check_condition(s->data.for_stmt.condition);
        check_stmt(s->data.for_stmt.step);
        check_stmt(s->data.for_stmt.body);
        break;
    case STMT_RETURN: {
        DataType t = check_expr(s->data.return_stmt.value);
        saw_return = 1;
        if (t != TYPE_UNKNOWN && !assignable(cur_ret, t))
            sem_error(s->base.line, s->base.col, "return type mismatch");
        break;
    }
    case STMT_READ: {
        DataType t = check_lvalue(s->data.read_stmt.target);
        if (t == TYPE_EVENT) sem_error(s->base.line, s->base.col, "cannot read an event");
        break;
    }
    case STMT_WRITE:
        check_write(s->data.write_stmt.value, s->base.line, s->base.col);
        break;
    case STMT_SWITCH: {
        DataType t = check_expr(s->data.switch_stmt.expression);
        if (t == TYPE_REAL || t == TYPE_EVENT)
            sem_error(s->base.line, s->base.col, "switch expression must be num, char, bool, or text");
        else if (t != TYPE_UNKNOWN && t != TYPE_NUM && t != TYPE_CHAR && t != TYPE_BOOL && t != TYPE_TEXT)
            sem_error(s->base.line, s->base.col, "switch expression must be num, char, bool, or text");
        for (NodeList *n = s->data.switch_stmt.cases; n; n = n->next) {
            Case *c = (Case *)n->node;
            DataType ct = TYPE_UNKNOWN;
            if (c->value) {
                switch (c->value->kind) {
                case LIT_NUM: ct = TYPE_NUM; break;
                case LIT_REAL: ct = TYPE_REAL; break;
                case LIT_CHAR: ct = TYPE_CHAR; break;
                case LIT_TEXT: ct = TYPE_TEXT; break;
                case LIT_BOOL: ct = TYPE_BOOL; break;
                }
            }
            if (t != TYPE_UNKNOWN && ct != t)
                sem_error(c->base.line, c->base.col, "case type does not match switch");
            for (NodeList *m = s->data.switch_stmt.cases; m != n; m = m->next) {
                Case *o = (Case *)m->node;
                if (!o->value || !c->value || o->value->kind != c->value->kind) continue;
                int same = 0;
                if (c->value->kind == LIT_NUM) same = o->value->value.num == c->value->value.num;
                if (c->value->kind == LIT_REAL) same = o->value->value.real == c->value->value.real;
                if (c->value->kind == LIT_CHAR) same = o->value->value.ch == c->value->value.ch;
                if (c->value->kind == LIT_BOOL) same = o->value->value.boolean == c->value->value.boolean;
                if (c->value->kind == LIT_TEXT && o->value->value.text && c->value->value.text)
                    same = strcmp(o->value->value.text, c->value->value.text) == 0;
                if (same) sem_error(c->base.line, c->base.col, "duplicate case");
            }
            check_stmt(c->body);
        }
        check_stmt(s->data.switch_stmt.default_stmt);
        break;
    }
    }
}

static int list_len(NodeList *n) {
    int c = 0;
    for (; n; n = n->next) c++;
    return c;
}

static void check_initializer_expr(Expr *e, DataType expect, int global, int line, int col) {
    if (global && !pure_literal(e))
        sem_error(line, col, "global initializer must be a literal");
    DataType t = check_expr(e);
    if (t != TYPE_UNKNOWN && !assignable(expect, t))
        sem_error(e->base.line, e->base.col, "type mismatch");
}

static void declare_local(VarDecl *v) {
    int length = -1;
    if (v->array_length) {
        if (v->array_length->kind != LIT_NUM || v->array_length->value.num <= 0)
            sem_error(v->array_length->base.line, v->array_length->base.col,
                      "array length must be greater than zero");
        else length = v->array_length->value.num;
    }
    if (v->initializer)
        check_initializer_expr(v->initializer, v->type, 0, v->base.line, v->base.col);
    if (v->array_initializer) {
        if (length >= 0 && list_len(v->array_initializer) != length)
            sem_error(v->base.line, v->base.col, "initializer count does not match array length");
        for (NodeList *n = v->array_initializer; n; n = n->next)
            check_initializer_expr((Expr *)n->node, v->type, 0, v->base.line, v->base.col);
    }
    if (v->event_initializer) check_event(v->event_initializer);
    if (v->event_array_initializer) {
        if (length >= 0 && list_len(v->event_array_initializer) != length)
            sem_error(v->base.line, v->base.col, "initializer count does not match array length");
        for (NodeList *n = v->event_array_initializer; n; n = n->next)
            check_event((EventLit *)n->node);
    }
    if (lookup_here(v->name)) {
        sem_error(v->base.line, v->base.col, "redeclaration of '%s'", v->name);
        return;
    }
    Symbol *s = add_symbol(length >= 0 ? SYM_ARRAY : SYM_VAR, v->name, v->type, cur_func);
    s->array_len = length;
    annotate((Node *)v, s->tac_name);
}

static void check_block(Block *b, int function_body) {
    if (!b) return;
    if (!function_body) push_scope();
    for (NodeList *n = b->items; n; n = n->next) {
        if (n->node->kind == NODE_VAR_DECL) declare_local((VarDecl *)n->node);
        else if (n->node->kind == NODE_STMT) check_stmt((Stmt *)n->node);
    }
    if (!function_body) pop_scope();
}

static void check_function(FunDecl *f) {
    const char *saved = cur_func;
    DataType saved_ret = cur_ret;
    int saved_saw = saw_return;
    cur_func = f->name;
    cur_ret = f->return_type;
    saw_return = 0;
    push_scope();
    int i = 0;
    for (NodeList *n = f->params; n; n = n->next, i++) {
        Param *p = (Param *)n->node;
        if (lookup_here(p->name)) {
            sem_error(p->base.line, p->base.col, "redeclaration of '%s'", p->name);
            continue;
        }
        Symbol *s = add_symbol(SYM_VAR, p->name, p->type, f->name);
        s->param_index = i;
    }
    check_block(f->body, 1);
    if (!saw_return && !has_return_block(f->body))
        sem_error(f->base.line, f->base.col, "function '%s' has no return", f->name);
    pop_scope();
    cur_func = saved;
    cur_ret = saved_ret;
    saw_return = saved_saw;
}

static void enter_global(Node *node) {
    if (node->kind == NODE_VAR_DECL) {
        VarDecl *v = (VarDecl *)node;
        if (lookup_here(v->name)) {
            sem_error(v->base.line, v->base.col, "redeclaration of '%s'", v->name);
            return;
        }
        int length = -1;
        if (v->array_length && v->array_length->kind == LIT_NUM) length = v->array_length->value.num;
        Symbol *s = add_symbol(v->array_length ? SYM_ARRAY : SYM_VAR, v->name, v->type, NULL);
        s->array_len = length;
        annotate((Node *)v, s->tac_name);
    } else if (node->kind == NODE_FUN_DECL) {
        FunDecl *f = (FunDecl *)node;
        if (lookup_here(f->name)) {
            sem_error(f->base.line, f->base.col, "redeclaration of '%s'", f->name);
            return;
        }
        Symbol *s = add_symbol(SYM_FUNC, f->name, f->return_type, NULL);
        s->nparams = list_len(f->params);
        if (s->nparams) {
            s->params = xcalloc((size_t)s->nparams, sizeof *s->params);
            int i = 0;
            for (NodeList *n = f->params; n; n = n->next, i++)
                s->params[i] = ((Param *)n->node)->type;
        }
    }
}

static void check_main(void) {
    Symbol *main_sym = NULL;
    for (Symbol *s = result->symbols; s; s = s->next) {
        if (s->kind == SYM_FUNC && strcmp(s->name, "main") == 0) main_sym = s;
    }
    if (!main_sym) {
        sem_error(1, 1, "missing main");
        return;
    }
    if (main_sym->type != TYPE_NUM || main_sym->nparams != 0)
        sem_error(1, 1, "main must be fn num main()");
}

SemResult *sem_analyze(Program *program) {
    result = xcalloc(1, sizeof *result);
    push_scope();
    if (program) {
        for (Decl *d = program->declarations; d; d = d->next) enter_global(d->node);
        for (Decl *d = program->declarations; d; d = d->next) {
            if (d->node->kind == NODE_VAR_DECL) {
                VarDecl *v = (VarDecl *)d->node;
                if (v->array_length && (v->array_length->kind != LIT_NUM || v->array_length->value.num <= 0))
                    sem_error(v->array_length->base.line, v->array_length->base.col,
                              "array length must be greater than zero");
                if (v->initializer)
                    check_initializer_expr(v->initializer, v->type, 1, v->base.line, v->base.col);
                if (v->array_initializer) {
                    if (v->array_length && v->array_length->kind == LIT_NUM &&
                        v->array_length->value.num > 0 &&
                        list_len(v->array_initializer) != v->array_length->value.num)
                        sem_error(v->base.line, v->base.col, "initializer count does not match array length");
                    for (NodeList *n = v->array_initializer; n; n = n->next)
                        check_initializer_expr((Expr *)n->node, v->type, 1, v->base.line, v->base.col);
                }
                if (v->event_initializer) check_event(v->event_initializer);
                if (v->event_array_initializer) {
                    if (v->array_length && v->array_length->kind == LIT_NUM &&
                        v->array_length->value.num > 0 &&
                        list_len(v->event_array_initializer) != v->array_length->value.num)
                        sem_error(v->base.line, v->base.col, "initializer count does not match array length");
                    for (NodeList *n = v->event_array_initializer; n; n = n->next)
                        check_event((EventLit *)n->node);
                }
                if (v->type == TYPE_EVENT && v->initializer && !v->event_initializer)
                    sem_error(v->base.line, v->base.col, "global initializer must be a literal");
            } else if (d->node->kind == NODE_FUN_DECL) {
                check_function((FunDecl *)d->node);
            }
        }
        check_main();
    }
    pop_scope();
    SemResult *out = result;
    result = NULL;
    scope = NULL;
    return out;
}

void sem_free(SemResult *sem) {
    if (!sem) return;
    for (Ann *a = sem->anns; a;) {
        Ann *n = a->next;
        free(a->tac_name);
        free(a);
        a = n;
    }
    for (Symbol *s = sem->symbols; s;) {
        Symbol *n = s->next;
        free(s->name);
        free(s->tac_name);
        free(s->func);
        free(s->params);
        free(s);
        s = n;
    }
    free(sem);
}
