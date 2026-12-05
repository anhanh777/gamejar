import java.nio.file.Files;
import java.nio.file.Path;
import jdk.internal.org.objectweb.asm.*;
import jdk.internal.org.objectweb.asm.tree.*;

public final class PatchStudioMounts implements Opcodes {
    private static final String HELPER = "game/StudioMounts";

    public static void main(String[] args) throws Exception {
        Path folder = Path.of(args[0]);
        for (String owner : new String[]{HELPER, "game/g", "game/h", "game/k"}) {
            Path path = folder.resolve(owner + ".class");
            ClassNode model = new ClassNode();
            new ClassReader(Files.readAllBytes(path)).accept(model, owner.equals(HELPER) ? ClassReader.SKIP_FRAMES : 0);
            if (owner.equals(HELPER)) model.version = V1_3;
            else if (owner.equals("game/g")) patchPlayer(model);
            else if (owner.equals("game/h")) patchMenu(model);
            else {
                patchSave(model);
                patchCamera(model);
            }
            ClassWriter writer = new ClassWriter(ClassWriter.COMPUTE_MAXS);
            model.accept(writer);
            Files.write(path, writer.toByteArray());
        }
    }

    private static MethodNode method(ClassNode model, String name, String desc) {
        return model.methods.stream().filter(entry -> entry.name.equals(name) && entry.desc.equals(desc)).findFirst()
            .orElseThrow(() -> new IllegalStateException("Missing mount method " + model.name + "." + name + desc));
    }

    private static MethodInsnNode helper(String name, String desc) {
        return new MethodInsnNode(INVOKESTATIC, HELPER, name, desc, false);
    }

    private static boolean field(AbstractInsnNode node, String owner, String name, int opcode) {
        return node instanceof FieldInsnNode entry && entry.getOpcode() == opcode && entry.owner.equals(owner) && entry.name.equals(name);
    }

    private static boolean call(AbstractInsnNode node, String owner, String name, String desc) {
        return node instanceof MethodInsnNode entry && entry.owner.equals(owner) && entry.name.equals(name) && entry.desc.equals(desc);
    }

    private static InsnList loadPlayerSlots() {
        InsnList code = new InsnList();
        code.add(new VarInsnNode(ALOAD, 0));
        code.add(new FieldInsnNode(GETFIELD, "game/g", "P", "[B"));
        return code;
    }

    private static FieldInsnNode story() {
        return new FieldInsnNode(GETSTATIC, "game/c", "t", "B");
    }

    private static void patchPlayer(ClassNode model) {
        int changes = 0;
        MethodNode constructor = method(model, "<init>", "()V");
        for (AbstractInsnNode node : constructor.instructions.toArray()) {
            if (field(node, "game/g", "P", PUTFIELD)) {
                constructor.instructions.insertBefore(node, helper("extend", "([B)[B"));
                changes++;
            }
        }
        MethodNode owned = method(model, "f", "(I)Z");
        owned.instructions.clear();
        owned.tryCatchBlocks.clear();
        owned.instructions.add(loadPlayerSlots());
        owned.instructions.add(new VarInsnNode(ILOAD, 1));
        owned.instructions.add(story());
        owned.instructions.add(helper("owned", "([BII)Z"));
        owned.instructions.add(new InsnNode(IRETURN));
        MethodNode allowed = method(model, "g", "(I)Z");
        allowed.instructions.clear();
        allowed.tryCatchBlocks.clear();
        allowed.instructions.add(new VarInsnNode(ALOAD, 0));
        allowed.instructions.add(new FieldInsnNode(GETFIELD, "game/g", "Q", "[B"));
        allowed.instructions.add(new VarInsnNode(ILOAD, 1));
        allowed.instructions.add(story());
        allowed.instructions.add(new MethodInsnNode(INVOKESTATIC, "game/k", "a", "()Lgame/k;", false));
        allowed.instructions.add(new InsnNode(DUP));
        allowed.instructions.add(new FieldInsnNode(GETFIELD, "game/k", "f", "I"));
        allowed.instructions.add(new InsnNode(SWAP));
        allowed.instructions.add(new FieldInsnNode(GETFIELD, "game/k", "g", "I"));
        allowed.instructions.add(helper("canRide", "([BIIII)Z"));
        allowed.instructions.add(new InsnNode(IRETURN));
        MethodNode mount = method(model, "h", "(I)V");
        for (AbstractInsnNode node : mount.instructions.toArray()) {
            if (node.getOpcode() == IADD && node.getPrevious().getOpcode() == ICONST_1) {
                mount.instructions.remove(node.getPrevious());
                mount.instructions.set(node, helper("sprite", "(I)I"));
                changes++;
            }
            if (node.getOpcode() == BASTORE) {
                InsnList clear = loadPlayerSlots();
                clear.add(new VarInsnNode(ILOAD, 1));
                clear.add(helper("switchMount", "([BI)V"));
                mount.instructions.insertBefore(node, clear);
                changes++;
            }
        }
        MethodNode dismount = method(model, "s", "()V");
        InsnList clear = loadPlayerSlots();
        clear.add(helper("clearActive", "([B)V"));
        dismount.instructions.insert(clear);
        if (changes != 3) throw new IllegalStateException("Unexpected player mount bytecode: " + changes);
    }

    private static void patchMenu(ClassNode model) {
        method(model, "ad", "()V").instructions.insert(helper("openMenu", "()V"));
        MethodNode draw = method(model, "bm", "()V");
        MethodNode keys = method(model, "ae", "()V");
        int routes = 0, labels = 0, icons = 0;
        for (MethodNode entry : new MethodNode[]{draw, keys}) {
            for (AbstractInsnNode node : entry.instructions.toArray()) {
                if (call(node, "game/g", "f", "(I)Z") || call(node, "game/g", "g", "(I)Z") || call(node, "game/g", "h", "(I)V")) {
                    entry.instructions.insertBefore(node, helper("menuSlot", "(I)I"));
                    routes++;
                }
                if (entry == draw && node instanceof IntInsnNode icon && icon.operand == 260) {
                    entry.instructions.insertBefore(node, new VarInsnNode(ILOAD, 1));
                    entry.instructions.set(node, helper("menuSprite", "(I)I"));
                    icons++;
                }
                if (entry == draw && field(node, "k", "a", PUTFIELD)) {
                    InsnList label = new InsnList();
                    label.add(new VarInsnNode(ILOAD, 1));
                    label.add(new VarInsnNode(ALOAD, 0));
                    label.add(new FieldInsnNode(GETFIELD, "game/h", "b", "I"));
                    label.add(story());
                    label.add(helper("menuLabel", "(Ljava/lang/String;III)Ljava/lang/String;"));
                    entry.instructions.insertBefore(node, label);
                    labels++;
                }
            }
        }
        if (routes != 5 || labels != 6 || icons != 1) throw new IllegalStateException("Unexpected native ride menu bytecode.");
        LabelNode original = new LabelNode(), next = new LabelNode(), page = new LabelNode();
        InsnList code = new InsnList();
        code.add(new VarInsnNode(ALOAD, 0));
        code.add(new MethodInsnNode(INVOKEVIRTUAL, "game/h", "j", "()Z", false));
        code.add(new JumpInsnNode(IFNE, original));
        readKey(code, 4100);
        code.add(new JumpInsnNode(IFEQ, next));
        code.add(new InsnNode(ICONST_M1));
        code.add(new JumpInsnNode(GOTO, page));
        code.add(next);
        readKey(code, 8448);
        code.add(new JumpInsnNode(IFEQ, original));
        code.add(new InsnNode(ICONST_1));
        code.add(page);
        code.add(helper("changePage", "(I)V"));
        code.add(new VarInsnNode(ALOAD, 0));
        code.add(new FieldInsnNode(GETFIELD, "game/h", "p", "Lab;"));
        code.add(new LdcInsnNode("/data/ui/ride.ui"));
        code.add(new MethodInsnNode(INVOKEVIRTUAL, "ab", "a", "(Ljava/lang/String;)V", false));
        code.add(new VarInsnNode(ALOAD, 0));
        code.add(new MethodInsnNode(INVOKEVIRTUAL, "game/h", "ad", "()V", false));
        code.add(new VarInsnNode(ALOAD, 0));
        code.add(new InsnNode(ICONST_1));
        code.add(new FieldInsnNode(PUTFIELD, "game/h", "g", "Z"));
        code.add(new InsnNode(RETURN));
        code.add(original);
        keys.instructions.insert(code);
    }

    private static void readKey(InsnList code, int mask) {
        code.add(new VarInsnNode(ALOAD, 0));
        code.add(new FieldInsnNode(GETFIELD, "game/h", "o", "Lan;"));
        code.add(new LdcInsnNode(mask));
        code.add(new MethodInsnNode(INVOKEVIRTUAL, "an", "k", "(I)Z", false));
    }

    private static void patchSave(ClassNode model) {
        int bounds = 0, writes = 0, reads = 0;
        for (MethodNode entry : new MethodNode[]{method(model, "a", "(Lgame/g;)Z"), method(model, "b", "(Lgame/g;)Z")}) {
            for (AbstractInsnNode node : entry.instructions.toArray()) {
                if (field(node, "game/g", "P", GETFIELD) && node.getNext().getOpcode() == ARRAYLENGTH) {
                    AbstractInsnNode length = node.getNext();
                    entry.instructions.set(length, new InsnNode(POP));
                    entry.instructions.insert(node.getNext(), new InsnNode(ICONST_4));
                    bounds++;
                }
                if (field(node, "game/g", "t", GETFIELD) && call(node.getNext(), "java/io/DataOutputStream", "writeByte", "(I)V")) {
                    VarInsnNode output = (VarInsnNode)node.getPrevious().getPrevious().getPrevious();
                    AbstractInsnNode write = node.getNext();
                    entry.instructions.insert(node, helper("legacySlot", "(I)I"));
                    InsnList extra = new InsnList();
                    extra.add(new VarInsnNode(ALOAD, output.var));
                    extra.add(new VarInsnNode(ALOAD, 0));
                    extra.add(new FieldInsnNode(GETFIELD, "game/k", "c", "Lgame/g;"));
                    extra.add(new FieldInsnNode(GETFIELD, "game/g", "t", "I"));
                    extra.add(helper("saveSelection", "(Ljava/io/DataOutputStream;I)V"));
                    entry.instructions.insert(write, extra);
                    writes++;
                }
                if (field(node, "game/g", "t", PUTFIELD) && call(node.getPrevious(), "java/io/DataInputStream", "readByte", "()B")) {
                    VarInsnNode input = (VarInsnNode)node.getPrevious().getPrevious();
                    InsnList extra = new InsnList();
                    extra.add(new VarInsnNode(ALOAD, input.var));
                    extra.add(helper("readSelection", "(ILjava/io/DataInputStream;)I"));
                    entry.instructions.insertBefore(node, extra);
                    reads++;
                }
            }
        }
        if (bounds != 2 || writes != 1 || reads != 1) throw new IllegalStateException("Unexpected native mount save bytecode.");
    }

    private static void patchCamera(ClassNode model) {
        int changes = 0;
        for (MethodNode entry : model.methods) {
            for (AbstractInsnNode node : entry.instructions.toArray()) {
                if (!field(node, "game/g", "t", GETFIELD)) continue;
                AbstractInsnNode unit = node.getNext();
                if (unit.getOpcode() != ICONST_1 || unit.getNext().getOpcode() != IADD ||
                    unit.getNext().getNext().getOpcode() != IALOAD) continue;
                entry.instructions.insert(node, helper("permissionSlot", "(I)I"));
                changes++;
            }
        }
        if (changes != 3) throw new IllegalStateException("Unexpected native mount camera offsets: " + changes);
    }
}
