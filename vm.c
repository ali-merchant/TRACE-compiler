#include "vm.h"
#include "custom.tab.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

extern const char *trace_current_filename;

typedef struct Val Val;
typedef struct Arr Arr;
typedef struct Ev Ev;

struct Arr {
    int len;
    DataType elem;
    Val *items;
};

struct Val {
    DataType type;
    int is_array;
    int is_event;
    int num;
    double real;
    int ch;
    int boolean;
    char *text;
    Arr *arr;
    Ev *ev;
};

struct Ev {
    Val store[6];
};

typedef struct Slot {
    char *name;
    Val v;
    int is_array;
    DataType type;
    int param_index;
} Slot;

typedef struct Frame {
    Slot *slots;
    int nslots;
    Val reg[8];
    int ret_pc;
    struct Frame *caller;
} Frame;

typedef enum {
    BC_MOV, BC_MOVI, BC_LOAD, BC_STORE, BC_ALOAD, BC_ASTORE,
    BC_ADD, BC_SUB, BC_MUL, BC_DIV, BC_MOD, BC_NEG, BC_NOT, BC_CMP,
    BC_JMP, BC_JZ, BC_PARAM, BC_CALL, BC_RET, BC_READ, BC_WRITE, BC_HALT, BC_LABEL
} Bop;

typedef struct Imm {
    int is_event;
    DataType type;
    int num, ch, boolean;
    double real;
    char *text;
    int ev[4];
    char *op, *target;
} Imm;

typedef struct Bc {
    Bop op;
    int rd, rs, rt, cmpop, nargs, line, col;
    DataType type;
    char *name;
    Imm imm;
} Bc;

typedef struct FuncT {
    char *name;
    Slot *slots;
    int nslots;
    char **params;
    int nparams;
} FuncT;

struct VmImage {
    Bc *code;
    int n;
    int cost;
    int peeled;
    int *peeled_rd;
    FuncT *funcs;
    int nfuncs;
    Slot *globals;
    int nglobals;
    char **trash;
    int ntrash, trash_cap;
};

static void *xcalloc(size_t n, size_t size) {
    void *p = calloc(n, size);
    if (!p) { fputs("trace: out of memory\n", stderr); exit(EXIT_FAILURE); }
    return p;
}

static char *xstrdup(const char *s) {
    size_t n = strlen(s ? s : "") + 1;
    char *p = xcalloc(n, 1);
    if (s) memcpy(p, s, n);
    return p;
}

static Val zero_val(DataType t) {
    Val v;
    memset(&v, 0, sizeof v);
    v.type = t;
    if (t == TYPE_TEXT) v.text = "";
    if (t == TYPE_EVENT) v.is_event = 1;
    return v;
}

static Arr *new_array(int len, DataType elem) {
    Arr *a = xcalloc(1, sizeof *a);
    a->len = len;
    a->elem = elem;
    a->items = xcalloc((size_t)(len > 0 ? len : 1), sizeof *a->items);
    for (int i = 0; i < len; i++) a->items[i] = zero_val(elem);
    return a;
}

static int field_slot(const char *name) {
    if (!name) return -1;
    if (strcmp(name, "id") == 0) return 0;
    if (strcmp(name, "seq") == 0) return 1;
    if (strcmp(name, "pid") == 0) return 2;
    if (strcmp(name, "parent") == 0) return 3;
    if (strcmp(name, "op") == 0) return 4;
    if (strcmp(name, "target") == 0) return 5;
    return -1;
}

static Imm imm_from(const Operand *o) {
    Imm m;
    memset(&m, 0, sizeof m);
    switch (o->kind) {
    case OPND_NUM: m.type = TYPE_NUM; m.num = o->num; break;
    case OPND_REAL: m.type = TYPE_REAL; m.real = o->real; break;
    case OPND_CHAR: m.type = TYPE_CHAR; m.ch = o->ch; break;
    case OPND_BOOL: m.type = TYPE_BOOL; m.boolean = o->boolean; break;
    case OPND_TEXT: m.type = TYPE_TEXT; m.text = xstrdup(o->text ? o->text : ""); break;
    case OPND_EVENT:
        m.is_event = 1; m.type = TYPE_EVENT;
        m.ev[0] = o->ev_id; m.ev[1] = o->ev_seq; m.ev[2] = o->ev_pid; m.ev[3] = o->ev_parent;
        m.op = xstrdup(o->ev_op ? o->ev_op : "");
        m.target = xstrdup(o->ev_target ? o->ev_target : "");
        break;
    default: break;
    }
    return m;
}

static int cost_of(Bop op) {
    switch (op) {
    case BC_MUL: case BC_CALL: return 2;
    case BC_DIV: case BC_MOD: case BC_LOAD: case BC_STORE:
    case BC_ALOAD: case BC_ASTORE: case BC_READ: case BC_WRITE: return 3;
    case BC_LABEL: return 0;
    default: return 1;
    }
}

static const Symbol *sym_by_tac(const SemResult *sem, const char *tac) {
    for (Symbol *s = sem->symbols; s; s = s->next)
        if (s->tac_name && strcmp(s->tac_name, tac) == 0) return s;
    return NULL;
}

static int slot_has(Slot *slots, int n, const char *name) {
    for (int i = 0; i < n; i++) if (strcmp(slots[i].name, name) == 0) return 1;
    return 0;
}

static void add_slot(Slot **slots, int *n, int *cap, const char *name, DataType type, int is_array, int len, int param_index) {
    Slot *s;
    if (slot_has(*slots, *n, name)) return;
    if (*n >= *cap) {
        *cap = *cap ? *cap * 2 : 16;
        *slots = realloc(*slots, (size_t)*cap * sizeof **slots);
        if (!*slots) { fputs("trace: out of memory\n", stderr); exit(EXIT_FAILURE); }
    }
    s = &(*slots)[(*n)++];
    memset(s, 0, sizeof *s);
    s->name = xstrdup(name);
    s->type = type;
    s->param_index = param_index;
    s->is_array = is_array;
    if (is_array) {
        s->v.is_array = 1;
        s->v.type = type;
        s->v.arr = new_array(len > 0 ? len : 0, type);
    } else s->v = zero_val(type);
}

static void note_name(Slot **slots, int *n, int *cap, const SemResult *sem, const char *name, const char *func) {
    const Symbol *s;
    if (!name) return;
    if (strncmp(name, "g.", 2) == 0) return;
    if (func) {
        size_t n = strlen(func);
        if (strncmp(name, func, n) != 0 || name[n] != '.') return;
    }
    s = sym_by_tac(sem, name);
    if (s && s->kind == SYM_ARRAY)
        add_slot(slots, n, cap, name, s->type, 1, s->array_len, s->param_index);
    else if (s)
        add_slot(slots, n, cap, name, s->type, 0, 0, s->param_index);
    else
        add_slot(slots, n, cap, name, TYPE_NUM, 0, 0, -1);
}

static void note_op(Slot **slots, int *n, int *cap, const SemResult *sem, const Operand *o, const char *func) {
    if (o && o->kind == OPND_NAME) note_name(slots, n, cap, sem, o->name, func);
}

typedef struct Build {
    Bc *code;
    int n, cap;
} Build;

static Bc *eb(Build *b, Bop op, int line, int col) {
    Bc *in;
    if (b->n >= b->cap) {
        b->cap = b->cap ? b->cap * 2 : 64;
        b->code = realloc(b->code, (size_t)b->cap * sizeof *b->code);
        if (!b->code) { fputs("trace: out of memory\n", stderr); exit(EXIT_FAILURE); }
    }
    in = &b->code[b->n++];
    memset(in, 0, sizeof *in);
    in->op = op;
    in->line = line > 0 ? line : 1;
    in->col = col > 0 ? col : 1;
    return in;
}

static void load_op(Build *b, const Operand *o, int reg, int line, int col) {
    Bc *in;
    if (o->kind == OPND_NAME) {
        in = eb(b, BC_LOAD, line, col);
        in->rd = reg;
        in->name = xstrdup(o->name);
        return;
    }
    in = eb(b, BC_MOVI, line, col);
    in->rd = reg;
    in->imm = imm_from(o);
}

static void gen_one(Build *b, const Instr *in) {
    int line = in->line, col = in->col;
    switch (in->op) {
    case TAC_LABEL: {
        Bc *lab = eb(b, BC_LABEL, line, col);
        lab->name = xstrdup(in->label ? in->label : "?");
        break;
    }
    case TAC_GOTO: {
        Bc *j = eb(b, BC_JMP, line, col);
        j->name = xstrdup(in->label ? in->label : "?");
        break;
    }
    case TAC_IFZ:
        load_op(b, &in->a, 1, line, col);
        {
            Bc *j = eb(b, BC_JZ, line, col);
            j->rd = 1;
            j->name = xstrdup(in->label ? in->label : "?");
        }
        break;
    case TAC_COPY:
        load_op(b, &in->a, 0, line, col);
        {
            Bc *st = eb(b, BC_STORE, line, col);
            st->rs = 0;
            st->name = xstrdup(in->dst.name ? in->dst.name : "?");
        }
        break;
    case TAC_UN:
        load_op(b, &in->a, 1, line, col);
        {
            Bc *op = eb(b, in->oper == NOT ? BC_NOT : (in->oper == PLUS ? BC_MOV : BC_NEG), line, col);
            op->rd = 0; op->rs = 1;
        }
        {
            Bc *st = eb(b, BC_STORE, line, col);
            st->rs = 0;
            st->name = xstrdup(in->dst.name ? in->dst.name : "?");
        }
        break;
    case TAC_BIN:
        load_op(b, &in->a, 1, line, col);
        load_op(b, &in->b, 2, line, col);
        if (in->oper == OR) {
            Bc *add = eb(b, BC_ADD, line, col);
            add->rd = 3; add->rs = 1; add->rt = 2;
            Bc *z = eb(b, BC_MOVI, line, col);
            z->rd = 1; z->imm.type = TYPE_NUM;
            Bc *cmp = eb(b, BC_CMP, line, col);
            cmp->cmpop = NE; cmp->rd = 0; cmp->rs = 3; cmp->rt = 1;
        } else {
            Bop op = BC_ADD;
            int cmp = 0;
            if (in->oper == MINUS) op = BC_SUB;
            else if (in->oper == STAR || in->oper == AND) op = BC_MUL;
            else if (in->oper == SLASH) op = BC_DIV;
            else if (in->oper == PERCENT) op = BC_MOD;
            else if (in->oper == LT || in->oper == GT || in->oper == LE || in->oper == GE || in->oper == EQ || in->oper == NE) {
                op = BC_CMP; cmp = in->oper;
            }
            Bc *ins = eb(b, op, line, col);
            ins->rd = 0; ins->rs = 1; ins->rt = 2; ins->cmpop = cmp;
        }
        {
            Bc *st = eb(b, BC_STORE, line, col);
            st->rs = 0;
            st->name = xstrdup(in->dst.name ? in->dst.name : "?");
        }
        break;
    case TAC_LOAD:
        load_op(b, &in->a, 1, line, col);
        load_op(b, &in->b, 2, line, col);
        {
            Bc *ld = eb(b, BC_ALOAD, line, col);
            ld->rd = 0; ld->rs = 1; ld->rt = 2;
            Bc *st = eb(b, BC_STORE, line, col);
            st->rs = 0; st->name = xstrdup(in->dst.name ? in->dst.name : "?");
        }
        break;
    case TAC_FIELD: {
        Operand idx = {0};
        idx.kind = OPND_NUM;
        idx.num = field_slot(in->field);
        load_op(b, &in->a, 1, line, col);
        load_op(b, &idx, 2, line, col);
        Bc *ld = eb(b, BC_ALOAD, line, col);
        ld->rd = 0; ld->rs = 1; ld->rt = 2;
        Bc *st = eb(b, BC_STORE, line, col);
        st->rs = 0; st->name = xstrdup(in->dst.name ? in->dst.name : "?");
        break;
    }
    case TAC_STORE:
        load_op(b, &in->dst, 1, line, col);
        load_op(b, &in->a, 2, line, col);
        load_op(b, &in->b, 3, line, col);
        {
            Bc *st = eb(b, BC_ASTORE, line, col);
            st->rd = 1; st->rs = 2; st->rt = 3;
        }
        break;
    case TAC_PARAM:
        load_op(b, &in->a, 1, line, col);
        { Bc *p = eb(b, BC_PARAM, line, col); p->rs = 1; }
        break;
    case TAC_CALL: {
        Bc *c = eb(b, BC_CALL, line, col);
        c->name = xstrdup(in->call_name ? in->call_name : "?");
        c->nargs = in->nargs;
        Bc *st = eb(b, BC_STORE, line, col);
        st->rs = 0; st->name = xstrdup(in->dst.name ? in->dst.name : "?");
        break;
    }
    case TAC_RET:
        load_op(b, &in->a, 0, line, col);
        eb(b, BC_RET, line, col);
        break;
    case TAC_READ: {
        Bc *rd = eb(b, BC_READ, line, col);
        rd->rd = 0; rd->type = in->type;
        Bc *st = eb(b, BC_STORE, line, col);
        st->rs = 0; st->name = xstrdup(in->dst.name ? in->dst.name : "?");
        break;
    }
    case TAC_WRITE:
        load_op(b, &in->a, 1, line, col);
        { Bc *w = eb(b, BC_WRITE, line, col); w->rs = 1; }
        break;
    }
}

static char *render_imm(const Imm *m) {
    char *buf = xcalloc(128, 1);
    if (m->is_event) {
        snprintf(buf, 128, "{id:%d, seq:%d, pid:%d, parent:%d, op:\"%s\", target:\"%s\"}",
                 m->ev[0], m->ev[1], m->ev[2], m->ev[3], m->op ? m->op : "", m->target ? m->target : "");
        return buf;
    }
    switch (m->type) {
    case TYPE_NUM: snprintf(buf, 128, "%d", m->num); break;
    case TYPE_REAL: {
        char tmp[64];
        snprintf(tmp, sizeof tmp, "%.15g", m->real);
        if (!strchr(tmp, '.') && !strchr(tmp, 'e') && !strchr(tmp, 'E')) snprintf(buf, 128, "%s.0", tmp);
        else snprintf(buf, 128, "%s", tmp);
        break;
    }
    case TYPE_CHAR: snprintf(buf, 128, "'%c'", m->ch); break;
    case TYPE_BOOL: snprintf(buf, 128, "%s", m->boolean ? "yes" : "no"); break;
    case TYPE_TEXT: snprintf(buf, 128, "\"%s\"", m->text ? m->text : ""); break;
    default: snprintf(buf, 128, "0"); break;
    }
    return buf;
}

static const char *cmp_name(int op) {
    switch (op) {
    case LT: return "lt"; case GT: return "gt"; case LE: return "le";
    case GE: return "ge"; case EQ: return "eq"; case NE: return "ne";
    default: return "eq";
    }
}

static void keep_text(VmImage *vm, char *s) {
    if (vm->ntrash >= vm->trash_cap) {
        vm->trash_cap = vm->trash_cap ? vm->trash_cap * 2 : 32;
        vm->trash = realloc(vm->trash, (size_t)vm->trash_cap * sizeof *vm->trash);
    }
    vm->trash[vm->ntrash++] = s;
}

static int runtime_error(const Bc *in, const char *msg) {
    fprintf(stderr, "%s:%d:%d: runtime: %s\n",
            trace_current_filename ? trace_current_filename : "<input>",
            in && in->line ? in->line : 1, in && in->col ? in->col : 1, msg);
    return 1;
}

static Val make_event(const Imm *m) {
    Val v = zero_val(TYPE_EVENT);
    v.ev = xcalloc(1, sizeof *v.ev);
    for (int i = 0; i < 4; i++) {
        v.ev->store[i] = zero_val(TYPE_NUM);
        v.ev->store[i].num = m->ev[i];
    }
    v.ev->store[4] = zero_val(TYPE_TEXT);
    v.ev->store[4].text = m->op ? m->op : "";
    v.ev->store[5] = zero_val(TYPE_TEXT);
    v.ev->store[5].text = m->target ? m->target : "";
    return v;
}

static int truth(const Val *v) {
    if (v->type == TYPE_REAL) return v->real != 0.0;
    if (v->type == TYPE_BOOL) return v->boolean != 0;
    return v->num != 0;
}

static int cmp_vals(int op, const Val *a, const Val *b) {
    if (a->type == TYPE_TEXT || b->type == TYPE_TEXT) {
        int same = strcmp(a->text ? a->text : "", b->text ? b->text : "") == 0;
        return op == NE ? !same : same;
    }
    if (a->type == TYPE_CHAR || b->type == TYPE_CHAR) {
        int same = a->ch == b->ch;
        return op == NE ? !same : same;
    }
    if (a->type == TYPE_BOOL || b->type == TYPE_BOOL) {
        int same = truth(a) == truth(b);
        return op == NE ? !same : same;
    }
    double x = a->type == TYPE_REAL ? a->real : a->num;
    double y = b->type == TYPE_REAL ? b->real : b->num;
    switch (op) {
    case LT: return x < y; case GT: return x > y; case LE: return x <= y;
    case GE: return x >= y; case EQ: return x == y; case NE: return x != y;
    default: return 0;
    }
}

VmImage *vm_compile(const TacProg *prog, const SemResult *sem) {
    VmImage *vm = xcalloc(1, sizeof *vm);
    Build b = {0};
    int first_fn = prog ? prog->n : 0;
    int func_cap = 0;
    if (prog) {
        for (int i = 0; i < prog->n; i++) {
            if (prog->code[i].op == TAC_LABEL && prog->code[i].label && prog->code[i].label[0] == '@') {
                first_fn = i;
                break;
            }
        }
        for (int i = 0; i < first_fn; i++) gen_one(&b, &prog->code[i]);
    }
    {
        Bc *call = eb(&b, BC_CALL, 1, 1);
        call->name = xstrdup("main");
        call->nargs = 0;
        eb(&b, BC_HALT, 1, 1);
    }
    if (prog) {
        const char *func = NULL;
        for (int i = first_fn; i < prog->n; i++) {
            if (prog->code[i].op == TAC_LABEL && prog->code[i].label && prog->code[i].label[0] == '@') {
                func = prog->code[i].label + 1;
                if (vm->nfuncs >= func_cap) {
                    func_cap = func_cap ? func_cap * 2 : 4;
                    vm->funcs = realloc(vm->funcs, (size_t)func_cap * sizeof *vm->funcs);
                }
                FuncT *fn = &vm->funcs[vm->nfuncs++];
                memset(fn, 0, sizeof *fn);
                fn->name = xstrdup(func);
            }
        }
    }
    if (sem) {
        int gcap = 0;
        for (Symbol *s = sem->symbols; s; s = s->next) {
            if (s->kind == SYM_FUNC || !s->tac_name) continue;
            if (!s->func) {
                add_slot(&vm->globals, &vm->nglobals, &gcap, s->tac_name, s->type,
                         s->kind == SYM_ARRAY, s->array_len, -1);
            }
        }
        for (int f = 0; f < vm->nfuncs; f++) {
            int cap = 0;
            int start = -1, end = prog->n;
            for (int i = 0; i < prog->n; i++) {
                if (prog->code[i].op == TAC_LABEL && prog->code[i].label &&
                    prog->code[i].label[0] == '@' && strcmp(prog->code[i].label + 1, vm->funcs[f].name) == 0)
                    start = i;
                else if (start >= 0 && prog->code[i].op == TAC_LABEL && prog->code[i].label &&
                         prog->code[i].label[0] == '@') { end = i; break; }
            }
            for (Symbol *s = sem->symbols; s; s = s->next) {
                if (!s->func || strcmp(s->func, vm->funcs[f].name) != 0 || s->kind == SYM_FUNC) continue;
                add_slot(&vm->funcs[f].slots, &vm->funcs[f].nslots, &cap, s->tac_name, s->type,
                         s->kind == SYM_ARRAY, s->array_len, s->param_index);
                if (s->param_index >= 0) {
                    if (s->param_index >= vm->funcs[f].nparams) {
                        vm->funcs[f].params = realloc(vm->funcs[f].params, (size_t)(s->param_index + 1) * sizeof *vm->funcs[f].params);
                        for (int k = vm->funcs[f].nparams; k <= s->param_index; k++) vm->funcs[f].params[k] = NULL;
                        vm->funcs[f].nparams = s->param_index + 1;
                    }
                    vm->funcs[f].params[s->param_index] = xstrdup(s->tac_name);
                }
            }
            if (start >= 0) {
                for (int i = start; i < end; i++) {
                    note_op(&vm->funcs[f].slots, &vm->funcs[f].nslots, &cap, sem, &prog->code[i].dst, vm->funcs[f].name);
                    note_op(&vm->funcs[f].slots, &vm->funcs[f].nslots, &cap, sem, &prog->code[i].a, vm->funcs[f].name);
                    note_op(&vm->funcs[f].slots, &vm->funcs[f].nslots, &cap, sem, &prog->code[i].b, vm->funcs[f].name);
                }
            }
        }
    }
    if (prog) for (int i = first_fn; i < prog->n; i++) gen_one(&b, &prog->code[i]);
    vm->peeled = 0;
    {
        int w = 0;
        for (int i = 0; i < b.n; i++) {
            if (b.code[i].op == BC_MOV && b.code[i].rd == b.code[i].rs) {
                int *more = realloc(vm->peeled_rd, (size_t)(vm->peeled + 1) * sizeof *vm->peeled_rd);
                if (!more) { fputs("trace: out of memory\n", stderr); exit(EXIT_FAILURE); }
                vm->peeled_rd = more;
                vm->peeled_rd[vm->peeled++] = b.code[i].rd;
                continue;
            }
            b.code[w++] = b.code[i];
        }
        b.n = w;
    }
    vm->code = b.code;
    vm->n = b.n;
    vm->cost = 0;
    for (int i = 0; i < vm->n; i++) vm->cost += cost_of(vm->code[i].op);
    return vm;
}

void vm_print(const VmImage *vm, FILE *out) {
    if (!vm || !out) return;
    for (int i = 0; i < vm->n; i++) {
        const Bc *in = &vm->code[i];
        switch (in->op) {
        case BC_LABEL: fprintf(out, "%s:\n", in->name); break;
        case BC_MOV: fprintf(out, "mov R%d, R%d\n", in->rd, in->rs); break;
        case BC_MOVI: {
            char *s = render_imm(&in->imm);
            fprintf(out, "movi R%d, %s\n", in->rd, s);
            free(s);
            break;
        }
        case BC_LOAD: fprintf(out, "load R%d, %s\n", in->rd, in->name); break;
        case BC_STORE: fprintf(out, "store %s, R%d\n", in->name, in->rs); break;
        case BC_ALOAD: fprintf(out, "aload R%d, R%d, R%d\n", in->rd, in->rs, in->rt); break;
        case BC_ASTORE: fprintf(out, "astore R%d, R%d, R%d\n", in->rd, in->rs, in->rt); break;
        case BC_ADD: fprintf(out, "add R%d, R%d, R%d\n", in->rd, in->rs, in->rt); break;
        case BC_SUB: fprintf(out, "sub R%d, R%d, R%d\n", in->rd, in->rs, in->rt); break;
        case BC_MUL: fprintf(out, "mul R%d, R%d, R%d\n", in->rd, in->rs, in->rt); break;
        case BC_DIV: fprintf(out, "div R%d, R%d, R%d\n", in->rd, in->rs, in->rt); break;
        case BC_MOD: fprintf(out, "mod R%d, R%d, R%d\n", in->rd, in->rs, in->rt); break;
        case BC_NEG: fprintf(out, "neg R%d, R%d\n", in->rd, in->rs); break;
        case BC_NOT: fprintf(out, "not R%d, R%d\n", in->rd, in->rs); break;
        case BC_CMP: fprintf(out, "cmp.%s R%d, R%d, R%d\n", cmp_name(in->cmpop), in->rd, in->rs, in->rt); break;
        case BC_JMP: fprintf(out, "jmp %s\n", in->name); break;
        case BC_JZ: fprintf(out, "jz R%d, %s\n", in->rd, in->name); break;
        case BC_PARAM: fprintf(out, "param R%d\n", in->rs); break;
        case BC_CALL: fprintf(out, "call %s, %d\n", in->name, in->nargs); break;
        case BC_RET: fputs("ret\n", out); break;
        case BC_READ: fprintf(out, "read R%d\n", in->rd); break;
        case BC_WRITE: fprintf(out, "write R%d\n", in->rs); break;
        case BC_HALT: fputs("halt\n", out); break;
        }
    }
    fprintf(out, "cost %d\n", vm->cost);
    for (int i = 0; i < vm->peeled; i++)
        fprintf(out, "peephole: deleted mov R%d, R%d\n", vm->peeled_rd[i], vm->peeled_rd[i]);
}

static Slot *find_slot(Frame *fr, Slot *globals, int nglobals, const char *name) {
    if (!name) return NULL;
    if (strncmp(name, "g.", 2) == 0) {
        for (int i = 0; i < nglobals; i++) if (strcmp(globals[i].name, name) == 0) return &globals[i];
        return NULL;
    }
    if (!fr) return NULL;
    for (int i = 0; i < fr->nslots; i++) if (strcmp(fr->slots[i].name, name) == 0) return &fr->slots[i];
    return NULL;
}

static int label_pc(const VmImage *vm, const char *name) {
    for (int i = 0; i < vm->n; i++) {
        if (vm->code[i].op == BC_LABEL && vm->code[i].name && strcmp(vm->code[i].name, name) == 0) return i;
    }
    return -1;
}

static Frame *make_frame(const FuncT *fn, int ret_pc, Frame *caller) {
    Frame *fr = xcalloc(1, sizeof *fr);
    fr->nslots = fn->nslots;
    fr->slots = xcalloc((size_t)(fn->nslots > 0 ? fn->nslots : 1), sizeof *fr->slots);
    fr->ret_pc = ret_pc;
    fr->caller = caller;
    for (int i = 0; i < fn->nslots; i++) {
        fr->slots[i] = fn->slots[i];
        fr->slots[i].name = fn->slots[i].name;
        if (fn->slots[i].is_array)
            fr->slots[i].v.arr = new_array(fn->slots[i].v.arr ? fn->slots[i].v.arr->len : 0, fn->slots[i].type);
    }
    return fr;
}

static const FuncT *find_func(const VmImage *vm, const char *name) {
    for (int i = 0; i < vm->nfuncs; i++) if (strcmp(vm->funcs[i].name, name) == 0) return &vm->funcs[i];
    return NULL;
}

static void print_val(const Val *v) {
    char buf[64];
    switch (v->type) {
    case TYPE_REAL:
        snprintf(buf, sizeof buf, "%.15g", v->real);
        if (!strchr(buf, '.') && !strchr(buf, 'e') && !strchr(buf, 'E')) printf("%s.0\n", buf);
        else printf("%s\n", buf);
        break;
    case TYPE_CHAR: printf("%c\n", v->ch); break;
    case TYPE_BOOL: printf("%s\n", v->boolean ? "yes" : "no"); break;
    case TYPE_TEXT: printf("%s\n", v->text ? v->text : ""); break;
    default: printf("%d\n", v->num); break;
    }
}

static int parse_input(DataType type, Val *out) {
    char buf[1024];
    char *end = NULL;
    if (scanf("%1023s", buf) != 1) return 0;
    memset(out, 0, sizeof *out);
    out->type = type;
    if (type == TYPE_NUM) {
        long n = strtol(buf, &end, 10);
        if (!end || *end || n < (-2147483647 - 1) || n > 2147483647) return 0;
        out->num = (int)n;
        return 1;
    }
    if (type == TYPE_REAL) {
        if (!strchr(buf, '.')) return 0;
        out->real = strtod(buf, &end);
        return end && !*end;
    }
    if (type == TYPE_CHAR) {
        if (strlen(buf) != 1) return 0;
        out->ch = (unsigned char)buf[0];
        return 1;
    }
    if (type == TYPE_BOOL) {
        if (strcmp(buf, "yes") == 0) { out->boolean = 1; return 1; }
        if (strcmp(buf, "no") == 0) { out->boolean = 0; return 1; }
        return 0;
    }
    if (type == TYPE_TEXT) { out->text = xstrdup(buf); return 1; }
    return 0;
}

int vm_exec(VmImage *vm) {
    Frame *fr = NULL;
    Val stack[256];
    int sp = 0;
    int pc = 0;
    if (!vm) return 1;
    while (pc >= 0 && pc < vm->n) {
        Bc *in = &vm->code[pc];
        int next = pc + 1;
        switch (in->op) {
        case BC_LABEL: break;
        case BC_HALT: return 0;
        case BC_MOV: if (fr) fr->reg[in->rd] = fr->reg[in->rs]; break;
        case BC_MOVI:
            if (!fr) fr = xcalloc(1, sizeof *fr);
            if (in->imm.is_event) fr->reg[in->rd] = make_event(&in->imm);
            else {
                Val v = zero_val(in->imm.type);
                v.num = in->imm.num; v.real = in->imm.real; v.ch = in->imm.ch;
                v.boolean = in->imm.boolean; v.text = in->imm.text ? in->imm.text : "";
                fr->reg[in->rd] = v;
            }
            break;
        case BC_LOAD: {
            Slot *s = find_slot(fr, vm->globals, vm->nglobals, in->name);
            if (!fr) fr = xcalloc(1, sizeof *fr);
            if (!s) return runtime_error(in, "unknown name");
            fr->reg[in->rd] = s->v;
            break;
        }
        case BC_STORE: {
            Slot *s = find_slot(fr, vm->globals, vm->nglobals, in->name);
            if (!s) return runtime_error(in, "unknown name");
            if (s->type == TYPE_REAL && fr->reg[in->rs].type == TYPE_NUM) {
                Val v = zero_val(TYPE_REAL);
                v.real = fr->reg[in->rs].num;
                s->v = v;
            } else s->v = fr->reg[in->rs];
            break;
        }
        case BC_ALOAD: {
            Val base = fr->reg[in->rs], idx = fr->reg[in->rt];
            if (idx.type != TYPE_NUM) return runtime_error(in, "type error");
            if (base.is_array && base.arr) {
                if (idx.num < 0 || idx.num >= base.arr->len) return runtime_error(in, "index out of range");
                fr->reg[in->rd] = base.arr->items[idx.num];
            } else if (base.is_event || base.type == TYPE_EVENT) {
                if (!base.ev) return runtime_error(in, "uninitialized event");
                if (idx.num < 0 || idx.num > 5) return runtime_error(in, "index out of range");
                fr->reg[in->rd] = base.ev->store[idx.num];
            } else return runtime_error(in, "type error");
            break;
        }
        case BC_ASTORE: {
            Val base = fr->reg[in->rd], idx = fr->reg[in->rs];
            if (idx.type != TYPE_NUM) return runtime_error(in, "type error");
            if (!base.is_array || !base.arr) return runtime_error(in, "type error");
            if (idx.num < 0 || idx.num >= base.arr->len) return runtime_error(in, "index out of range");
            if (base.arr->elem == TYPE_REAL && fr->reg[in->rt].type == TYPE_NUM) {
                Val v = zero_val(TYPE_REAL);
                v.real = fr->reg[in->rt].num;
                base.arr->items[idx.num] = v;
            } else base.arr->items[idx.num] = fr->reg[in->rt];
            break;
        }
        case BC_ADD: case BC_SUB: case BC_MUL: case BC_DIV: case BC_MOD: {
            Val a = fr->reg[in->rs], b = fr->reg[in->rt], r;
            memset(&r, 0, sizeof r);
            if (in->op == BC_ADD && a.type == TYPE_TEXT && b.type == TYPE_TEXT) {
                size_t n = strlen(a.text ? a.text : "") + strlen(b.text ? b.text : "");
                char *s = xcalloc(n + 1, 1);
                snprintf(s, n + 1, "%s%s", a.text ? a.text : "", b.text ? b.text : "");
                keep_text(vm, s);
                r.type = TYPE_TEXT; r.text = s;
            } else if (a.type == TYPE_BOOL && b.type == TYPE_BOOL && in->op == BC_MUL) {
                r.type = TYPE_BOOL; r.boolean = a.boolean && b.boolean;
            } else if (a.type == TYPE_BOOL && b.type == TYPE_BOOL && in->op == BC_ADD) {
                r.type = TYPE_NUM; r.num = (a.boolean ? 1 : 0) + (b.boolean ? 1 : 0);
            } else if ((a.type == TYPE_NUM || a.type == TYPE_REAL) && (b.type == TYPE_NUM || b.type == TYPE_REAL)) {
                int real = a.type == TYPE_REAL || b.type == TYPE_REAL;
                double x = a.type == TYPE_REAL ? a.real : a.num;
                double y = b.type == TYPE_REAL ? b.real : b.num;
                if ((in->op == BC_DIV || in->op == BC_MOD) && y == 0.0) return runtime_error(in, "division by zero");
                if (in->op == BC_MOD && real) return runtime_error(in, "type error");
                if (!real && in->op != BC_DIV) {
                    int xi = a.num, yi = b.num;
                    r.type = TYPE_NUM;
                    if (in->op == BC_ADD) r.num = xi + yi;
                    else if (in->op == BC_SUB) r.num = xi - yi;
                    else if (in->op == BC_MUL) r.num = xi * yi;
                    else r.num = xi % yi;
                } else if (!real && in->op == BC_DIV) {
                    r.type = TYPE_NUM; r.num = a.num / b.num;
                } else {
                    r.type = TYPE_REAL;
                    if (in->op == BC_ADD) r.real = x + y;
                    else if (in->op == BC_SUB) r.real = x - y;
                    else if (in->op == BC_MUL) r.real = x * y;
                    else r.real = x / y;
                }
            } else return runtime_error(in, "type error");
            fr->reg[in->rd] = r;
            break;
        }
        case BC_NEG: {
            Val a = fr->reg[in->rs], r = zero_val(a.type);
            if (a.type == TYPE_REAL) r.real = -a.real;
            else if (a.type == TYPE_NUM) r.num = -a.num;
            else return runtime_error(in, "type error");
            fr->reg[in->rd] = r;
            break;
        }
        case BC_NOT: {
            Val r = zero_val(TYPE_BOOL);
            r.boolean = !truth(&fr->reg[in->rs]);
            fr->reg[in->rd] = r;
            break;
        }
        case BC_CMP: {
            Val r = zero_val(TYPE_BOOL);
            r.boolean = cmp_vals(in->cmpop, &fr->reg[in->rs], &fr->reg[in->rt]);
            fr->reg[in->rd] = r;
            break;
        }
        case BC_JMP: next = label_pc(vm, in->name); break;
        case BC_JZ: if (!truth(&fr->reg[in->rd])) next = label_pc(vm, in->name); break;
        case BC_PARAM:
            if (sp >= 256) return runtime_error(in, "type error");
            stack[sp++] = fr->reg[in->rs];
            break;
        case BC_CALL: {
            const FuncT *fn = find_func(vm, in->name);
            Val args[64];
            int entry;
            char label[128];
            if (!fn || in->nargs > 64 || sp < in->nargs) return runtime_error(in, "type error");
            for (int i = in->nargs - 1; i >= 0; i--) args[i] = stack[--sp];
            snprintf(label, sizeof label, "@%s", in->name);
            entry = label_pc(vm, label);
            if (entry < 0) return runtime_error(in, "type error");
            {
                Frame *nf = make_frame(fn, next, fr);
                for (int i = 0; i < in->nargs && i < fn->nparams; i++) {
                    Slot *s = find_slot(nf, vm->globals, vm->nglobals, fn->params[i]);
                    if (!s) continue;
                    if (s->type == TYPE_REAL && args[i].type == TYPE_NUM) {
                        Val v = zero_val(TYPE_REAL);
                        v.real = args[i].num;
                        s->v = v;
                    } else s->v = args[i];
                }
                fr = nf;
            }
            next = entry;
            break;
        }
        case BC_RET: {
            Val v = fr ? fr->reg[0] : zero_val(TYPE_NUM);
            Frame *dead = fr;
            if (!fr) return 0;
            next = fr->ret_pc;
            fr = fr->caller;
            if (fr) fr->reg[0] = v;
            if (dead) {
                for (int i = 0; i < dead->nslots; i++) if (dead->slots[i].is_array) {
                    free(dead->slots[i].v.arr ? dead->slots[i].v.arr->items : NULL);
                    free(dead->slots[i].v.arr);
                }
                free(dead->slots);
                free(dead);
            }
            if (!fr && next >= 0) {
                /* return into the startup frame, which may not exist */
                if (!fr) {
                    fr = xcalloc(1, sizeof *fr);
                    fr->reg[0] = v;
                }
            }
            break;
        }
        case BC_READ: {
            Val v;
            if (!parse_input(in->type, &v)) return runtime_error(in, "bad input");
            if (!fr) fr = xcalloc(1, sizeof *fr);
            if (v.type == TYPE_TEXT && v.text) keep_text(vm, v.text);
            fr->reg[in->rd] = v;
            break;
        }
        case BC_WRITE: print_val(&fr->reg[in->rs]); break;
        }
        pc = next;
    }
    return 0;
}

void vm_free(VmImage *vm) {
    if (!vm) return;
    for (int i = 0; i < vm->n; i++) {
        free(vm->code[i].name);
        free(vm->code[i].imm.text);
        free(vm->code[i].imm.op);
        free(vm->code[i].imm.target);
    }
    free(vm->code);
    for (int i = 0; i < vm->nglobals; i++) {
        free(vm->globals[i].name);
        if (vm->globals[i].is_array && vm->globals[i].v.arr) {
            free(vm->globals[i].v.arr->items);
            free(vm->globals[i].v.arr);
        }
    }
    free(vm->globals);
    for (int f = 0; f < vm->nfuncs; f++) {
        free(vm->funcs[f].name);
        for (int i = 0; i < vm->funcs[f].nslots; i++) {
            free(vm->funcs[f].slots[i].name);
            if (vm->funcs[f].slots[i].is_array && vm->funcs[f].slots[i].v.arr) {
                free(vm->funcs[f].slots[i].v.arr->items);
                free(vm->funcs[f].slots[i].v.arr);
            }
        }
        free(vm->funcs[f].slots);
        for (int i = 0; i < vm->funcs[f].nparams; i++) free(vm->funcs[f].params[i]);
        free(vm->funcs[f].params);
    }
    free(vm->funcs);
    for (int i = 0; i < vm->ntrash; i++) free(vm->trash[i]);
    free(vm->trash);
    free(vm->peeled_rd);
    free(vm);
}
