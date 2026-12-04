#include "tac.h"
#include "custom.tab.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static void *xcalloc(size_t n, size_t size) {
    void *p = calloc(n, size);
    if (!p) {
        fputs("trace: out of memory\n", stderr);
        exit(EXIT_FAILURE);
    }
    return p;
}

static char *xstrdup(const char *s) {
    size_t n = strlen(s ? s : "") + 1;
    char *p = xcalloc(n, 1);
    if (s) memcpy(p, s, n);
    return p;
}

void tac_operand_clear(Operand *op) {
    if (!op) return;
    free(op->name);
    free(op->text);
    free(op->ev_op);
    free(op->ev_target);
    memset(op, 0, sizeof *op);
}

Operand tac_clone(const Operand *op) {
    Operand c = *op;
    if (op->name) c.name = xstrdup(op->name);
    if (op->text) c.text = xstrdup(op->text);
    if (op->ev_op) c.ev_op = xstrdup(op->ev_op);
    if (op->ev_target) c.ev_target = xstrdup(op->ev_target);
    return c;
}

typedef struct Lower {
    SemResult *sem;
    TacProg *prog;
    const char *func;
    int temps;
    int labels;
    int line, col;
} Lower;

static void emit_grow(Lower *L) {
    if (L->prog->n >= L->prog->cap) {
        L->prog->cap = L->prog->cap ? L->prog->cap * 2 : 64;
        L->prog->code = realloc(L->prog->code, (size_t)L->prog->cap * sizeof *L->prog->code);
        if (!L->prog->code) {
            fputs("trace: out of memory\n", stderr);
            exit(EXIT_FAILURE);
        }
    }
}

static Instr *emit(Lower *L, TacOp op) {
    emit_grow(L);
    Instr *in = &L->prog->code[L->prog->n++];
    memset(in, 0, sizeof *in);
    in->op = op;
    in->line = L->line;
    in->col = L->col;
    return in;
}

static void at_node(Lower *L, const Node *n) {
    if (!n) return;
    L->line = n->line;
    L->col = n->col;
}

static Operand name_own(char *s) {
    Operand o;
    memset(&o, 0, sizeof o);
    o.kind = OPND_NAME;
    o.name = s;
    return o;
}

static char *fresh(Lower *L) {
    char buf[64];
    snprintf(buf, sizeof buf, "%s.t%d", L->func, L->temps++);
    return xstrdup(buf);
}

static char *newlab(Lower *L) {
    char buf[64];
    snprintf(buf, sizeof buf, "%s.L%d", L->func, L->labels++);
    return xstrdup(buf);
}

static char *place_of(Lower *L, const Node *node, const char *fallback) {
    const char *s = sem_tac_name(L->sem, node);
    return xstrdup(s ? s : fallback);
}

static Operand lit_of(Literal *lit) {
    Operand o;
    memset(&o, 0, sizeof o);
    if (!lit) return o;
    switch (lit->kind) {
    case LIT_NUM: o.kind = OPND_NUM; o.num = lit->value.num; break;
    case LIT_REAL: o.kind = OPND_REAL; o.real = lit->value.real; break;
    case LIT_CHAR: o.kind = OPND_CHAR; o.ch = lit->value.ch; break;
    case LIT_TEXT: o.kind = OPND_TEXT; o.text = xstrdup(lit->value.text ? lit->value.text : ""); break;
    case LIT_BOOL: o.kind = OPND_BOOL; o.boolean = lit->value.boolean; break;
    }
    return o;
}

static Operand event_of(EventLit *ev) {
    Operand o;
    memset(&o, 0, sizeof o);
    o.kind = OPND_EVENT;
    o.ev_op = xstrdup("");
    o.ev_target = xstrdup("");
    if (!ev) return o;
    for (NodeList *n = ev->fields; n; n = n->next) {
        FieldInit *f = (FieldInit *)n->node;
        if (!f->value) continue;
        if (strcmp(f->name, "id") == 0) o.ev_id = f->value->value.num;
        else if (strcmp(f->name, "seq") == 0) o.ev_seq = f->value->value.num;
        else if (strcmp(f->name, "pid") == 0) o.ev_pid = f->value->value.num;
        else if (strcmp(f->name, "parent") == 0) o.ev_parent = f->value->value.num;
        else if (strcmp(f->name, "op") == 0) {
            free(o.ev_op);
            o.ev_op = xstrdup(f->value->value.text ? f->value->value.text : "");
        } else if (strcmp(f->name, "target") == 0) {
            free(o.ev_target);
            o.ev_target = xstrdup(f->value->value.text ? f->value->value.text : "");
        }
    }
    return o;
}

static Operand num_op(int n) {
    Operand o;
    memset(&o, 0, sizeof o);
    o.kind = OPND_NUM;
    o.num = n;
    return o;
}

static Operand lower_expr(Lower *L, Expr *e);
static void lower_stmt(Lower *L, Stmt *s);
static void lower_block(Lower *L, Block *b);
static void lower_var(Lower *L, VarDecl *v);

static void store_into(Lower *L, Expr *lv, Operand value) {
    if (lv && lv->expr_kind == EXPR_INDEX) {
        Operand idx = lower_expr(L, lv->data.index.index);
        Instr *in = emit(L, TAC_STORE);
        in->dst = name_own(place_of(L, (Node *)lv, lv->data.index.name));
        in->a = idx;
        in->b = value;
        return;
    }
    Instr *in = emit(L, TAC_COPY);
    in->dst = name_own(place_of(L, (Node *)lv, lv && lv->expr_kind == EXPR_VAR ? lv->data.var.name : "tmp"));
    in->a = value;
}

static Operand lower_expr(Lower *L, Expr *e) {
    Operand none;
    memset(&none, 0, sizeof none);
    if (!e) return none;
    at_node(L, (Node *)e);
    switch (e->expr_kind) {
    case EXPR_LITERAL: return lit_of(e->data.literal);
    case EXPR_VAR: return name_own(place_of(L, (Node *)e, e->data.var.name));
    case EXPR_INDEX: {
        Operand idx = lower_expr(L, e->data.index.index);
        char *t = fresh(L);
        Instr *in = emit(L, TAC_LOAD);
        in->dst = name_own(xstrdup(t));
        in->a = name_own(place_of(L, (Node *)e, e->data.index.name));
        in->b = idx;
        return name_own(t);
    }
    case EXPR_FIELD: {
        Operand src;
        if (e->data.field.index) {
            Operand idx = lower_expr(L, e->data.field.index);
            char *tmp = fresh(L);
            Instr *load = emit(L, TAC_LOAD);
            load->dst = name_own(xstrdup(tmp));
            load->a = name_own(place_of(L, (Node *)e, e->data.field.base_name));
            load->b = idx;
            src = name_own(tmp);
        } else {
            src = name_own(place_of(L, (Node *)e, e->data.field.base_name));
        }
        char *t = fresh(L);
        Instr *in = emit(L, TAC_FIELD);
        in->dst = name_own(xstrdup(t));
        in->a = src;
        in->field = xstrdup(e->data.field.field_name);
        return name_own(t);
    }
    case EXPR_CALL: {
        int n = 0;
        for (NodeList *a = e->data.call.args; a; a = a->next) {
            Operand arg = lower_expr(L, (Expr *)a->node);
            Instr *p = emit(L, TAC_PARAM);
            at_node(L, (Node *)e);
            p->line = e->base.line;
            p->col = e->base.col;
            p->a = arg;
            n++;
        }
        char *t = fresh(L);
        Instr *in = emit(L, TAC_CALL);
        in->dst = name_own(xstrdup(t));
        in->call_name = xstrdup(e->data.call.name);
        in->nargs = n;
        return name_own(t);
    }
    case EXPR_ASSIGN: {
        Stmt *st = e->data.assignment;
        at_node(L, (Node *)st);
        Operand rhs = lower_expr(L, st->data.assign.value);
        Operand kept = tac_clone(&rhs);
        store_into(L, st->data.assign.target, rhs);
        return kept;
    }
    case EXPR_UNARY: {
        Operand v = lower_expr(L, e->data.unary.operand);
        char *t = fresh(L);
        Instr *in = emit(L, TAC_UN);
        at_node(L, (Node *)e);
        in->line = e->base.line;
        in->col = e->base.col;
        in->dst = name_own(xstrdup(t));
        in->a = v;
        in->oper = e->data.unary.op;
        return name_own(t);
    }
    case EXPR_BINARY: {
        Operand left = lower_expr(L, e->data.binary.left);
        Operand right = lower_expr(L, e->data.binary.right);
        char *t = fresh(L);
        Instr *in = emit(L, TAC_BIN);
        at_node(L, (Node *)e);
        in->line = e->base.line;
        in->col = e->base.col;
        in->dst = name_own(xstrdup(t));
        in->a = left;
        in->b = right;
        in->oper = e->data.binary.op;
        return name_own(t);
    }
    }
    return none;
}

static void lower_stmt(Lower *L, Stmt *s) {
    if (!s) return;
    at_node(L, (Node *)s);
    switch (s->stmt_kind) {
    case STMT_BLOCK:
        lower_block(L, s->data.block_stmt.block);
        break;
    case STMT_ASSIGN: {
        Operand rhs = lower_expr(L, s->data.assign.value);
        at_node(L, (Node *)s);
        store_into(L, s->data.assign.target, rhs);
        break;
    }
    case STMT_IF: {
        Operand c = lower_expr(L, s->data.if_stmt.condition);
        char *lend = newlab(L);
        if (s->data.if_stmt.else_branch) {
            char *lelse = newlab(L);
            Instr *jz = emit(L, TAC_IFZ);
            jz->a = c;
            jz->label = xstrdup(lelse);
            lower_stmt(L, s->data.if_stmt.then_branch);
            Instr *go = emit(L, TAC_GOTO);
            go->label = xstrdup(lend);
            Instr *lb = emit(L, TAC_LABEL);
            lb->label = lelse;
            lower_stmt(L, s->data.if_stmt.else_branch);
        } else {
            Instr *jz = emit(L, TAC_IFZ);
            jz->a = c;
            jz->label = xstrdup(lend);
            lower_stmt(L, s->data.if_stmt.then_branch);
        }
        Instr *end = emit(L, TAC_LABEL);
        end->label = lend;
        break;
    }
    case STMT_WHILE: {
        char *lcond = newlab(L);
        char *lend = newlab(L);
        Instr *top = emit(L, TAC_LABEL);
        top->label = lcond;
        Operand c = lower_expr(L, s->data.while_stmt.condition);
        Instr *jz = emit(L, TAC_IFZ);
        jz->a = c;
        jz->label = xstrdup(lend);
        lower_stmt(L, s->data.while_stmt.body);
        Instr *go = emit(L, TAC_GOTO);
        go->label = xstrdup(lcond);
        Instr *end = emit(L, TAC_LABEL);
        end->label = lend;
        break;
    }
    case STMT_DO_WHILE: {
        char *ltop = newlab(L);
        char *lend = newlab(L);
        Instr *top = emit(L, TAC_LABEL);
        top->label = ltop;
        lower_stmt(L, s->data.do_while_stmt.body);
        Operand c = lower_expr(L, s->data.do_while_stmt.condition);
        Instr *jz = emit(L, TAC_IFZ);
        jz->a = c;
        jz->label = xstrdup(lend);
        Instr *go = emit(L, TAC_GOTO);
        go->label = xstrdup(ltop);
        Instr *end = emit(L, TAC_LABEL);
        end->label = lend;
        break;
    }
    case STMT_FOR: {
        char *lcond = newlab(L);
        char *lend = newlab(L);
        lower_stmt(L, s->data.for_stmt.init);
        Instr *top = emit(L, TAC_LABEL);
        top->label = lcond;
        Operand c = lower_expr(L, s->data.for_stmt.condition);
        Instr *jz = emit(L, TAC_IFZ);
        jz->a = c;
        jz->label = xstrdup(lend);
        lower_stmt(L, s->data.for_stmt.body);
        lower_stmt(L, s->data.for_stmt.step);
        Instr *go = emit(L, TAC_GOTO);
        go->label = xstrdup(lcond);
        Instr *end = emit(L, TAC_LABEL);
        end->label = lend;
        break;
    }
    case STMT_SWITCH: {
        Operand v = lower_expr(L, s->data.switch_stmt.expression);
        char *lend = newlab(L);
        for (NodeList *n = s->data.switch_stmt.cases; n; n = n->next) {
            Case *c = (Case *)n->node;
            char *lnext = newlab(L);
            char *t = fresh(L);
            Instr *cmp = emit(L, TAC_BIN);
            at_node(L, (Node *)c);
            cmp->line = c->base.line;
            cmp->col = c->base.col;
            cmp->dst = name_own(xstrdup(t));
            cmp->a = tac_clone(&v);
            cmp->b = lit_of(c->value);
            cmp->oper = EQ;
            Instr *jz = emit(L, TAC_IFZ);
            jz->a = name_own(t);
            jz->label = xstrdup(lnext);
            lower_stmt(L, c->body);
            Instr *go = emit(L, TAC_GOTO);
            go->label = xstrdup(lend);
            Instr *nx = emit(L, TAC_LABEL);
            nx->label = lnext;
        }
        tac_operand_clear(&v);
        lower_stmt(L, s->data.switch_stmt.default_stmt);
        Instr *end = emit(L, TAC_LABEL);
        end->label = lend;
        break;
    }
    case STMT_RETURN: {
        Operand v = lower_expr(L, s->data.return_stmt.value);
        at_node(L, (Node *)s);
        Instr *in = emit(L, TAC_RET);
        in->a = v;
        break;
    }
    case STMT_WRITE: {
        Operand v = lower_expr(L, s->data.write_stmt.value);
        at_node(L, (Node *)s);
        Instr *in = emit(L, TAC_WRITE);
        in->a = v;
        break;
    }
    case STMT_READ: {
        Expr *lv = s->data.read_stmt.target;
        at_node(L, (Node *)s);
        if (lv && lv->expr_kind == EXPR_INDEX) {
            Operand idx = lower_expr(L, lv->data.index.index);
            char *t = fresh(L);
            Instr *rd = emit(L, TAC_READ);
            rd->dst = name_own(xstrdup(t));
            rd->type = lv->type;
            Instr *st = emit(L, TAC_STORE);
            st->dst = name_own(place_of(L, (Node *)lv, lv->data.index.name));
            st->a = idx;
            st->b = name_own(t);
        } else {
            Instr *rd = emit(L, TAC_READ);
            rd->dst = name_own(place_of(L, (Node *)lv, lv && lv->expr_kind == EXPR_VAR ? lv->data.var.name : "tmp"));
            rd->type = lv ? lv->type : TYPE_NUM;
        }
        break;
    }
    }
}

static void lower_block(Lower *L, Block *b) {
    if (!b) return;
    for (NodeList *n = b->items; n; n = n->next) {
        if (n->node->kind == NODE_VAR_DECL) lower_var(L, (VarDecl *)n->node);
        else if (n->node->kind == NODE_STMT) lower_stmt(L, (Stmt *)n->node);
    }
}

static void lower_var(Lower *L, VarDecl *v) {
    at_node(L, (Node *)v);
    char *place = place_of(L, (Node *)v, v->name);
    if (v->array_initializer) {
        int i = 0;
        for (NodeList *n = v->array_initializer; n; n = n->next, i++) {
            Operand val = lower_expr(L, (Expr *)n->node);
            at_node(L, (Node *)v);
            Instr *in = emit(L, TAC_STORE);
            in->dst = name_own(xstrdup(place));
            in->a = num_op(i);
            in->b = val;
        }
    } else if (v->event_array_initializer) {
        int i = 0;
        for (NodeList *n = v->event_array_initializer; n; n = n->next, i++) {
            Instr *in = emit(L, TAC_STORE);
            in->dst = name_own(xstrdup(place));
            in->a = num_op(i);
            in->b = event_of((EventLit *)n->node);
        }
    } else if (v->event_initializer) {
        Instr *in = emit(L, TAC_COPY);
        in->dst = name_own(xstrdup(place));
        in->a = event_of(v->event_initializer);
    } else if (v->initializer) {
        Operand val = lower_expr(L, v->initializer);
        at_node(L, (Node *)v);
        Instr *in = emit(L, TAC_COPY);
        in->dst = name_own(xstrdup(place));
        in->a = val;
    }
    free(place);
}

static void lower_fun(Lower *L, FunDecl *f) {
    L->func = f->name;
    L->temps = 0;
    L->labels = 0;
    at_node(L, (Node *)f);
    char buf[128];
    snprintf(buf, sizeof buf, "@%s", f->name);
    Instr *entry = emit(L, TAC_LABEL);
    entry->label = xstrdup(buf);
    lower_block(L, f->body);
}

TacProg *tac_lower(Program *program, SemResult *sem) {
    Lower L;
    memset(&L, 0, sizeof L);
    L.sem = sem;
    L.prog = xcalloc(1, sizeof *L.prog);
    if (!program) return L.prog;
    for (Decl *d = program->declarations; d; d = d->next) {
        if (d->node->kind == NODE_VAR_DECL) {
            L.func = "g";
            lower_var(&L, (VarDecl *)d->node);
        }
    }
    for (Decl *d = program->declarations; d; d = d->next) {
        if (d->node->kind == NODE_FUN_DECL) lower_fun(&L, (FunDecl *)d->node);
    }
    return L.prog;
}

static void render(FILE *f, const Operand *o) {
    char buf[64];
    if (!o || o->kind == OPND_NONE) {
        fputs("?", f);
        return;
    }
    switch (o->kind) {
    case OPND_NAME: fputs(o->name ? o->name : "?", f); break;
    case OPND_NUM: fprintf(f, "%d", o->num); break;
    case OPND_REAL:
        snprintf(buf, sizeof buf, "%.15g", o->real);
        if (!strchr(buf, '.') && !strchr(buf, 'e') && !strchr(buf, 'E')) fprintf(f, "%s.0", buf);
        else fputs(buf, f);
        break;
    case OPND_CHAR:
        fputc('\'', f);
        if (o->ch == '\n') fputs("\\n", f);
        else if (o->ch == '\t') fputs("\\t", f);
        else if (o->ch == '\\' || o->ch == '\'') fprintf(f, "\\%c", o->ch);
        else fputc(o->ch, f);
        fputc('\'', f);
        break;
    case OPND_TEXT: {
        const char *s = o->text ? o->text : "";
        fputc('"', f);
        for (; *s; s++) {
            if (*s == '\\' || *s == '"') fprintf(f, "\\%c", *s);
            else if (*s == '\n') fputs("\\n", f);
            else if (*s == '\t') fputs("\\t", f);
            else fputc(*s, f);
        }
        fputc('"', f);
        break;
    }
    case OPND_BOOL: fputs(o->boolean ? "yes" : "no", f); break;
    case OPND_EVENT:
        fprintf(f, "{id:%d, seq:%d, pid:%d, parent:%d, op:\"%s\", target:\"%s\"}",
                o->ev_id, o->ev_seq, o->ev_pid, o->ev_parent,
                o->ev_op ? o->ev_op : "", o->ev_target ? o->ev_target : "");
        break;
    default: break;
    }
}

static const char *opstr(int op) {
    switch (op) {
    case PLUS: return "+";
    case MINUS: return "-";
    case STAR: return "*";
    case SLASH: return "/";
    case PERCENT: return "%";
    case LT: return "<";
    case GT: return ">";
    case LE: return "<=";
    case GE: return ">=";
    case EQ: return "==";
    case NE: return "!=";
    case AND: return "&&";
    case OR: return "||";
    case NOT: return "!";
    default: return "?";
    }
}

void tac_print(const TacProg *prog, FILE *out) {
    if (!prog || !out) return;
    for (int i = 0; i < prog->n; i++) {
        const Instr *in = &prog->code[i];
        if (in->op == TAC_LABEL && in->label && in->label[0] == '@') continue;
        switch (in->op) {
        case TAC_COPY:
            render(out, &in->dst); fputs(" = ", out); render(out, &in->a); fputc('\n', out); break;
        case TAC_BIN:
            render(out, &in->dst); fputs(" = ", out); render(out, &in->a);
            fprintf(out, " %s ", opstr(in->oper)); render(out, &in->b); fputc('\n', out); break;
        case TAC_UN:
            render(out, &in->dst); fprintf(out, " = %s ", opstr(in->oper));
            render(out, &in->a); fputc('\n', out); break;
        case TAC_LOAD:
            render(out, &in->dst); fputs(" = ", out); render(out, &in->a);
            fputc('[', out); render(out, &in->b); fputs("]\n", out); break;
        case TAC_FIELD:
            render(out, &in->dst); fputs(" = field ", out); render(out, &in->a);
            fprintf(out, ", %s\n", in->field ? in->field : "?"); break;
        case TAC_STORE:
            render(out, &in->dst); fputc('[', out); render(out, &in->a);
            fputs("] = ", out); render(out, &in->b); fputc('\n', out); break;
        case TAC_PARAM: fputs("param ", out); render(out, &in->a); fputc('\n', out); break;
        case TAC_CALL:
            render(out, &in->dst); fprintf(out, " = call %s, %d\n", in->call_name ? in->call_name : "?", in->nargs); break;
        case TAC_RET: fputs("return ", out); render(out, &in->a); fputc('\n', out); break;
        case TAC_LABEL: fprintf(out, "%s:\n", in->label ? in->label : "?"); break;
        case TAC_IFZ:
            fputs("ifFalse ", out); render(out, &in->a);
            fprintf(out, " goto %s\n", in->label ? in->label : "?"); break;
        case TAC_GOTO: fprintf(out, "goto %s\n", in->label ? in->label : "?"); break;
        case TAC_READ: fputs("read ", out); render(out, &in->dst); fputc('\n', out); break;
        case TAC_WRITE: fputs("write ", out); render(out, &in->a); fputc('\n', out); break;
        }
    }
}

void tac_free(TacProg *prog) {
    if (!prog) return;
    for (int i = 0; i < prog->n; i++) {
        Instr *in = &prog->code[i];
        tac_operand_clear(&in->dst);
        tac_operand_clear(&in->a);
        tac_operand_clear(&in->b);
        free(in->label);
        free(in->field);
        free(in->call_name);
    }
    free(prog->code);
    free(prog);
}
