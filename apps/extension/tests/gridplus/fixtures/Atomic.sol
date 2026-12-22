// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// Disposable Anvil fixtures. Only the plain ERC-7821 batch mode is exercised.
contract Atomic {
    struct Call { address to; uint256 value; bytes data; }

    function supportsExecutionMode(bytes32 mode) external pure returns (bool) {
        return mode == bytes32(bytes1(0x01));
    }

    receive() external payable {}

    function execute(bytes32 mode, bytes calldata data) external payable {
        require(msg.sender == address(this) && msg.value == 0 && mode == bytes32(bytes1(0x01)));
        Call[] memory calls = abi.decode(data, (Call[]));
        for (uint256 i; i < calls.length; i++) {
            (bool success,) = calls[i].to.call{value: calls[i].value}(calls[i].data);
            require(success);
        }
    }
}

contract Token {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    function multicall(bytes[] calldata calls) external {
        for (uint256 i; i < calls.length; i++) {
            (bool ok,) = address(this).delegatecall(calls[i]);
            require(ok);
        }
    }
    function mint() external { balanceOf[msg.sender] += 100; }
    function transfer(address recipient, uint256 amount) external returns (bool) {
        balanceOf[msg.sender] -= amount;
        balanceOf[recipient] += amount;
        return true;
    }
    function approve(address spender, uint256 value) external returns (bool) {
        allowance[msg.sender][spender] = value;
        return true;
    }
}
