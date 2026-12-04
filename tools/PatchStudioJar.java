import java.nio.file.Files;
import java.nio.file.Path;
import jdk.internal.org.objectweb.asm.*;
import jdk.internal.org.objectweb.asm.tree.*;

public class PatchStudioJar implements Opcodes {
    private static final String RULES = "game/StudioJarRules";
    private static final String ART = "game/StudioSkillArt";
    private static final String GRAPHICS = "Ljavax/microedition/lcdui/Graphics;";

    public static void main(String[] args) throws Exception {
        Path folder = Path.of(args[0]);
        final boolean artwork = args[1].equals("artwork");
        downlevel(folder.resolve(RULES + ".class"));
        if (artwork) downlevel(folder.resolve(ART + ".class"));
        String[] owners = artwork ? new String[]{"game/b", "game/d", "game/g", "game/h", "k"}
            : new String[]{"game/b", "game/d", "game/g", "game/h"};
        for (String owner : owners) {
            Path file = folder.resolve(owner + ".class");
            ClassNode model = new ClassNode();
            new ClassReader(Files.readAllBytes(file)).accept(model, 0);
            for (MethodNode method : model.methods) {
                patch(owner, method);
                if (artwork) patchArtwork(owner, method);
            }
            if (artwork && owner.equals("game/d")) model.methods.add(replaceEffectDraw());
            ClassWriter writer = new ClassWriter(ClassWriter.COMPUTE_MAXS);
            model.accept(writer);
            Files.write(file, writer.toByteArray());
        }
    }

    private static void downlevel(Path file) throws Exception {
        ClassNode helper = new ClassNode();
        new ClassReader(Files.readAllBytes(file)).accept(helper, ClassReader.SKIP_FRAMES);
        helper.version = V1_3;
        ClassWriter helperWriter = new ClassWriter(ClassWriter.COMPUTE_FRAMES);
        helper.accept(helperWriter);
        Files.write(file, helperWriter.toByteArray());
    }

    private static MethodInsnNode art(String name, String descriptor) {
        return new MethodInsnNode(INVOKESTATIC, ART, name, descriptor, false);
    }

    private static void caster(InsnList code) {
        code.add(new VarInsnNode(ALOAD, 0));
        code.add(new FieldInsnNode(GETFIELD, "game/d", "h", "Lgame/b;"));
    }

    private static void skill(InsnList code) {
        caster(code);
        code.add(new FieldInsnNode(GETFIELD, "game/b", "D", "B"));
    }

    private static void phase(InsnList code) {
        code.add(new VarInsnNode(ALOAD, 0));
        code.add(new FieldInsnNode(GETFIELD, "game/d", "P", "B"));
    }

    private static MethodNode replaceEffectDraw() {
        MethodNode bridge = new MethodNode(ACC_PRIVATE | ACC_STATIC, "studioDrawEffect", "(Lah;" + GRAPHICS + "I)V", null, null);
        InsnList code = bridge.instructions;
        LabelNode original = new LabelNode();
        code.add(new VarInsnNode(ILOAD, 2));
        code.add(art("replaceOriginal", "(I)Z"));
        code.add(new JumpInsnNode(IFEQ, original));
        code.add(new InsnNode(RETURN));
        code.add(original);
        code.add(new FrameNode(F_NEW, 3, new Object[]{"ah", "javax/microedition/lcdui/Graphics", INTEGER}, 0, null));
        code.add(new VarInsnNode(ALOAD, 0));
        code.add(new VarInsnNode(ALOAD, 1));
        code.add(new MethodInsnNode(INVOKEVIRTUAL, "ah", "a", "(" + GRAPHICS + ")V", false));
        code.add(new InsnNode(RETURN));
        return bridge;
    }

    private static void patchArtwork(String owner, MethodNode method) {
        InsnList code = method.instructions;
        if (owner.equals("game/d") && method.name.equals("n") && method.desc.equals("()V")) {
            // I is the next step index. Only the first step of a cast starts playback.
            LabelNode proceed = new LabelNode();
            InsnList start = new InsnList();
            start.add(new VarInsnNode(ALOAD, 0));
            start.add(new FieldInsnNode(GETFIELD, owner, "I", "B"));
            start.add(new JumpInsnNode(IFNE, proceed));
            skill(start);
            caster(start);
            start.add(new MethodInsnNode(INVOKEVIRTUAL, "game/b", "q", "()I", false));
            skill(start);
            start.add(table());
            start.add(call("template", "(I[[[S)I"));
            for (boolean target : new boolean[]{false, true}) {
                for (String axis : new String[]{"i", "j"}) {
                    caster(start);
                    if (target) start.add(new FieldInsnNode(GETFIELD, "game/b", "p", "Ln;"));
                    start.add(new FieldInsnNode(GETFIELD, "n", axis, "I"));
                }
            }
            start.add(art("begin", "(IIIIIII)V"));
            start.add(proceed);
            start.add(new FrameNode(F_NEW, 1, new Object[]{owner}, 0, null));
            code.insert(start);
        }
        if (owner.equals("game/d") && method.name.equals("b") && method.desc.equals("()V")) {
            InsnList wait = new InsnList();
            LabelNode proceed = new LabelNode();
            phase(wait);
            wait.add(art("playing", "(I)Z"));
            wait.add(new JumpInsnNode(IFEQ, proceed));
            wait.add(new InsnNode(RETURN));
            wait.add(proceed);
            wait.add(new FrameNode(F_NEW, 1, new Object[]{owner}, 0, null));
            code.insert(wait);
        }
        for (AbstractInsnNode instruction : code.toArray()) {
            if (owner.equals("game/d") && method.name.equals("b") && method.desc.equals("(" + GRAPHICS + ")V") &&
                instruction instanceof MethodInsnNode draw && draw.name.equals("a") && draw.desc.equals(method.desc)) {
                if (draw.owner.equals("ah")) {
                    InsnList mode = new InsnList();
                    phase(mode);
                    code.insertBefore(draw, mode);
                    code.set(draw, new MethodInsnNode(INVOKESTATIC, owner, "studioDrawEffect", "(Lah;" + GRAPHICS + "I)V", false));
                } else if (draw.owner.equals("ab")) {
                    InsnList overlay = new InsnList();
                    overlay.add(new VarInsnNode(ALOAD, 1));
                    phase(overlay);
                    overlay.add(art("draw", "(" + GRAPHICS + "I)V"));
                    code.insertBefore(draw, overlay);
                }
            }
            if (owner.equals("game/h") && (method.name.equals("h") && method.desc.equals("(Lgame/b;)V") ||
                method.name.equals("bp") && method.desc.equals("()V")) && instruction instanceof MethodInsnNode text &&
                text.owner.equals("an") && text.name.equals("f") && before(text).getOpcode() == SALOAD) {
                AbstractInsnNode row = before(before(before(text)));
                if (row.getOpcode() == AALOAD) {
                    InsnList save = new InsnList();
                    save.add(new InsnNode(DUP));
                    save.add(new VarInsnNode(ISTORE, method.maxLocals));
                    code.insertBefore(row, save);
                    InsnList label = new InsnList();
                    label.add(new VarInsnNode(ILOAD, method.maxLocals));
                    label.add(art("label", "(Ljava/lang/String;I)Ljava/lang/String;"));
                    code.insert(text, label);
                }
            }
            if (owner.equals("k") && method.name.equals("a") && method.desc.equals("(" + GRAPHICS + "Lak;Ljava/lang/String;IIZBLy;B)V") &&
                instruction instanceof MethodInsnNode draw && draw.owner.equals("ae") && draw.name.equals("a")) {
                patchIconLabel(code, draw);
            }
        }
    }

    private static void patchIconLabel(InsnList code, MethodInsnNode draw) {
        // Locate the final draw call's arguments by their fixed text/rectangle layout.
        AbstractInsnNode cursor = before(draw);
        while (!(cursor instanceof VarInsnNode text && text.getOpcode() == ALOAD && text.var == 3)) cursor = before(cursor);
        AbstractInsnNode begin = before(cursor);
        InsnList icon = new InsnList();
        icon.add(new VarInsnNode(ALOAD, 1));
        icon.add(new VarInsnNode(ALOAD, 3));
        for (String field : new String[]{"a", "b", "d"}) {
            icon.add(new VarInsnNode(ALOAD, 2));
            icon.add(new FieldInsnNode(GETFIELD, "ak", field, "I"));
        }
        icon.add(art("icon", "(" + GRAPHICS + "Ljava/lang/String;III)V"));
        code.insertBefore(begin, icon);
        code.insert(cursor, art("clean", "(Ljava/lang/String;)Ljava/lang/String;"));
        for (AbstractInsnNode argument = next(cursor); argument != draw; argument = next(argument)) {
            if (!(argument instanceof FieldInsnNode field) || !field.owner.equals("ak") || !field.name.matches("[ac]")) continue;
            InsnList inset = new InsnList();
            inset.add(new VarInsnNode(ALOAD, 3));
            inset.add(art("iconSpace", "(Ljava/lang/String;)I"));
            inset.add(new InsnNode(field.name.equals("a") ? IADD : ISUB));
            code.insert(field, inset);
        }
    }

    private static MethodInsnNode call(String name, String descriptor) {
        return new MethodInsnNode(INVOKESTATIC, RULES, name, descriptor, false);
    }

    private static FieldInsnNode table() {
        return new FieldInsnNode(GETSTATIC, "aq", "c", "[[[S");
    }

    private static AbstractInsnNode next(AbstractInsnNode instruction) {
        AbstractInsnNode cursor = instruction.getNext();
        while (cursor != null && cursor.getOpcode() < 0) cursor = cursor.getNext();
        return cursor;
    }

    private static AbstractInsnNode before(AbstractInsnNode instruction) {
        AbstractInsnNode cursor = instruction.getPrevious();
        while (cursor != null && cursor.getOpcode() < 0) cursor = cursor.getPrevious();
        return cursor;
    }

    private static void patch(String owner, MethodNode method) {
        InsnList code = method.instructions;
        if (owner.equals("game/b") && method.name.equals("F") && method.desc.equals("()[I")) {
            code.clear();
            method.tryCatchBlocks.clear();
            if (method.localVariables != null) method.localVariables.clear();
            code.add(table());
            for (String field : new String[]{"V", "T", "z"}) {
                code.add(new VarInsnNode(ALOAD, 0));
                code.add(new FieldInsnNode(GETFIELD, owner, field, field.equals("z") ? "[B" : "I"));
            }
            code.add(call("learn", "([[[SII[B)[I"));
            code.add(new InsnNode(ARETURN));
            return;
        }
        if (owner.equals("game/g") && method.name.equals("a") && (method.desc.equals("(BIB)V") || method.desc.equals("(BI)B"))) {
            InsnList entry = new InsnList();
            entry.add(new VarInsnNode(ILOAD, 1));
            entry.add(new VarInsnNode(ILOAD, 2));
            entry.add(call("dexElementForSpecies", "(II)I"));
            entry.add(new VarInsnNode(ISTORE, 1));
            code.insert(entry);
        }
        for (AbstractInsnNode instruction : code.toArray()) {
            if (owner.equals("game/g") && method.name.equals("a") &&
                (method.desc.equals("(IIBS[I)V") || method.desc.equals("(IIIBS[I)V")) &&
                instruction instanceof MethodInsnNode apply && apply.owner.equals("game/b") &&
                apply.name.equals("b") && apply.desc.equals("([I)V")) {
                InsnList gift = new InsnList();
                gift.add(new VarInsnNode(ILOAD, method.desc.equals("(IIBS[I)V") ? 1 : 2));
                gift.add(table());
                gift.add(call("giftSkills", "([II[[[S)[I"));
                code.insertBefore(apply, gift);
            }
            if (instruction instanceof FieldInsnNode field && field.getOpcode() == GETFIELD &&
                field.owner.equals("game/b") && field.name.equals("D") && field.desc.equals("B")) {
                AbstractInsnNode after = next(field);
                if (after instanceof TableSwitchInsnNode || after instanceof LookupSwitchInsnNode ||
                    owner.equals("game/d") && after instanceof IntInsnNode number && (number.operand == 63 || number.operand == 69)) {
                    InsnList alias = new InsnList();
                    alias.add(table());
                    alias.add(call("template", "(I[[[S)I"));
                    code.insert(field, alias);
                }
            }
            if (owner.equals("game/b") && method.name.equals("b") && method.desc.equals("(Lgame/b;)[I") &&
                instruction instanceof FieldInsnNode field && field.owner.equals("game/g") &&
                (field.name.equals("W") || field.name.equals("X")) && next(next(field)).getOpcode() == IALOAD) {
                code.insert(next(field), call("dexElement", "(I)I"));
            }
            if (owner.equals("game/h") && instruction instanceof IntInsnNode number &&
                (number.getOpcode() == SIPUSH && number.operand == 365 ||
                 number.getOpcode() == BIPUSH && number.operand == 94)) {
                AbstractInsnNode addition = next(number);
                while (addition != null && addition.getOpcode() != IADD) addition = next(addition);
                if (addition == null) continue;
                if (number.operand == 365 && next(addition) instanceof MethodInsnNode resolve &&
                    resolve.owner.equals("an") && resolve.name.equals("f")) {
                    code.remove(number);
                    code.insertBefore(addition, table());
                    code.set(addition, call("label", "(I[[[S)I"));
                } else if (number.operand == 94 && next(addition) instanceof MethodInsnNode draw && draw.owner.equals("m")) {
                    code.insertBefore(addition, call("dexElement", "(I)I"));
                }
            }
            if (owner.equals("game/b") && method.name.equals("G") && method.desc.equals("()V") &&
                instruction instanceof MethodInsnNode learn && learn.owner.equals("game/b") && learn.name.equals("F")
                && learn.desc.equals("()[I")) code.insert(learn, call("orEmpty", "([I)[I"));
            if (owner.equals("game/b") && method.name.equals("G") && method.desc.equals("()V") &&
                instruction.getOpcode() == IMUL && before(instruction) instanceof IntInsnNode factor && factor.operand == 10) {
                InsnList starter = new InsnList();
                starter.add(new InsnNode(POP));
                starter.add(new VarInsnNode(ALOAD, 0));
                starter.add(new FieldInsnNode(GETFIELD, "game/b", "V", "I"));
                starter.add(table());
                starter.add(call("starter", "(I[[[S)I"));
                code.insertBefore(factor, starter);
                code.remove(factor);
                code.remove(instruction);
            }
            if (owner.equals("game/d") && method.name.equals("m") && method.desc.equals("(I)V") &&
                instruction.getOpcode() == IMUL && before(instruction) instanceof IntInsnNode factor && factor.operand == 10) {
                InsnList starter = new InsnList();
                starter.add(new InsnNode(POP));
                starter.add(new InsnNode(DUP));
                starter.add(new MethodInsnNode(INVOKEVIRTUAL, "game/b", "q", "()I", false));
                starter.add(table());
                starter.add(call("starter", "(I[[[S)I"));
                code.insertBefore(factor, starter);
                code.remove(factor);
                code.remove(instruction);
            }
            if (owner.equals("game/b") && (method.name.equals("T") || method.name.equals("y")) &&
                method.desc.endsWith(")Ljava/lang/String;") && instruction.getOpcode() == AALOAD &&
                next(instruction).getOpcode() == ARETURN) {
                InsnList label = new InsnList();
                label.add(new InsnNode(SWAP));
                label.add(new InsnNode(POP));
                label.add(table());
                label.add(call("label", "(I[[[S)I"));
                label.add(new MethodInsnNode(INVOKESTATIC, "an", "f", "(I)Ljava/lang/String;", false));
                code.insertBefore(instruction, label);
                code.remove(instruction);
            }
            if (owner.equals("game/h") && instruction.getOpcode() == IMUL && before(instruction) instanceof IntInsnNode factor &&
                factor.operand == 10 && before(factor) instanceof InsnNode readElement && readElement.getOpcode() == SALOAD &&
                before(readElement).getOpcode() == ICONST_1 && before(before(readElement)).getOpcode() == AALOAD &&
                next(instruction) instanceof VarInsnNode store && store.getOpcode() == ISTORE) {
                // The egg UI seeds a new pet from its species. Retain the species ID already loaded in the method.
                AbstractInsnNode species = before(before(before(readElement)));
                if (species instanceof VarInsnNode load && load.getOpcode() == ILOAD) {
                    InsnList starter = new InsnList();
                    starter.add(new InsnNode(POP));
                    starter.add(new VarInsnNode(ILOAD, load.var));
                    starter.add(table());
                    starter.add(call("starter", "(I[[[S)I"));
                    code.insertBefore(factor, starter);
                    code.remove(factor);
                    code.remove(instruction);
                }
            }
        }
    }
}
